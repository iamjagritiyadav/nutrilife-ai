import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {predict} from '../public/inference.js';
import {scaleNutrients,summarizeMeals} from '../public/nutrients.js';
import {normalizeFood,GET as foods} from '../api/foods.js';
import {GET as chatStatus,POST as chat} from '../api/chat.js';
const read=p=>JSON.parse(readFileSync(new URL('../public/'+p,import.meta.url)));
const manifest=read('manifest.json'),fixtures=read('parity_tests.json');
for(const [id,cfg] of Object.entries(manifest.models)){
 test('CatBoost Python parity: '+id,()=>{
  const result=predict(read(cfg.catboost_json),cfg,fixtures[id].input);
  assert.ok(Math.abs(result.estimate-fixtures[id].expected_prediction)<1e-6,JSON.stringify({result,expected:fixtures[id].expected_prediction}));
  assert.ok(result.lower>=0&&result.upper>=result.estimate);
 });
}
test('missing medical input is rejected',()=>{
 const cfg=manifest.models.peak_rise_D,input={...fixtures.peak_rise_D.input};delete input.hba1c;
 assert.throws(()=>predict(read(cfg.catboost_json),cfg,input),/hba1c/);
});
test('portion scaling and missing nutrient coverage',()=>{
 const a=scaleNutrients({energy:100,protein:10,iron:0},50),b=scaleNutrients({energy:200,protein:20},100);
 const summary=summarizeMeals([{nutrients:a},{nutrients:b}]);
 assert.equal(a.energy,50);assert.equal(summary.energy.total,250);assert.equal(summary.iron.total,0);assert.equal(summary.iron.known,1);assert.equal(summary.vitC.total,null);
 assert.throws(()=>scaleNutrients({energy:100},-10));
});
test('USDA nested nutrient mapping preserves missing values',()=>{
 const f=normalizeFood({fdcId:1,description:'Test',foodNutrients:[{nutrient:{id:1008,unitName:'kcal'},amount:42},{nutrient:{id:1162,unitName:'mg'},amount:5},{nutrient:{id:1106,unitName:'IU'},amount:9}]});
 assert.equal(f.nutrients.energy,42);assert.equal(f.nutrients.vitC,5);assert.equal(f.nutrients.vitA,undefined);
});
test('API validates search and handles missing Gemini key',async()=>{
 const a=await foods(new Request('http://local/api/foods'));assert.equal(a.status,400);
 const old=process.env.GEMINI_API_KEY;delete process.env.GEMINI_API_KEY;
 try{assert.equal((await chatStatus().json()).configured,false);assert.equal((await chat(new Request('http://local/api/chat',{method:'POST',body:'{}'}))).status,503)}finally{if(old!==undefined)process.env.GEMINI_API_KEY=old}
});
test('Gemini server route sends key only upstream and returns text',async()=>{
 const previous=globalThis.fetch,old=process.env.GEMINI_API_KEY,oldModel=process.env.GEMINI_MODEL,oldCode=process.env.GEMINI_ACCESS_CODE;
 process.env.GEMINI_API_KEY='mock-only';process.env.GEMINI_MODEL='gemini-test-flash';delete process.env.GEMINI_ACCESS_CODE;
 try{
  let called=false;
  globalThis.fetch=async(url,options)=>{called=true;assert.ok(String(url).includes('generativelanguage.googleapis.com'));assert.equal(options.headers['x-goog-api-key'],'mock-only');const payload=JSON.parse(options.body);assert.equal(payload.contents[0].parts[0].text,'Explain food labels.');return Response.json({candidates:[{content:{parts:[{text:'Read the serving size and nutrients.'}]}}]})};
  const reply=await chat(new Request('http://local/api/chat',{method:'POST',body:JSON.stringify({messages:[{role:'user',text:'Explain food labels.'}]})}));
  assert.equal(reply.status,200);const data=await reply.json();assert.ok(called);assert.equal(data.text,'Read the serving size and nutrients.');assert.ok(!JSON.stringify(data).includes('mock-only'));
  const denied=await chat(new Request('http://local/api/chat',{method:'POST',body:JSON.stringify({mode:'report',text:'test'})}));assert.equal(denied.status,400);
 }finally{
  globalThis.fetch=previous;
  for(const [k,v] of Object.entries({GEMINI_API_KEY:old,GEMINI_MODEL:oldModel,GEMINI_ACCESS_CODE:oldCode})){if(v===undefined)delete process.env[k];else process.env[k]=v}
 }
});
test('local food reference entries have provenance and values',()=>{
 const foods=read('data/foods.json');assert.equal(foods.length,104);
 const banana=foods.find(f=>f.id==='sr-9040');assert.equal(banana.ndbNumber,'9040');assert.equal(banana.nutrients.vitC,8.7);assert.ok(banana.source.includes('USDA SR28'));
});
