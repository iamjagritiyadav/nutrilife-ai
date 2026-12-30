import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseLocalMeal,normalizeParsedMeal,calculateMeal,makeModelInput,mealBmi,mealType,inferMealTime} from '../public/smart-meal.js';
import {predict} from '../public/inference.js';
import {POST as chat} from '../api/chat.js';
const read=p=>JSON.parse(readFileSync(new URL('../public/'+p,import.meta.url)));
const foods=read('data/foods.json'), manifest=read('manifest.json');
const profile={age:45,gender:'F',height:165,weight:70,researchConsent:true,conditions:['Type 2 diabetes']};
test('natural language portions work in English, Hinglish and Hindi',()=>{
 for(const desc of ['2 paratha and 1 cup chai','Subah 2 parathe aur 1 cup chai pi','दो पराठे और एक कप चाय']){
  const parsed=parseLocalMeal(desc,foods);
  assert.deepEqual(parsed.items.map(x=>[x.food.id,x.grams]),[['local-4',160],['local-63',150]]);
  assert.deepEqual(parsed.unmatched,[]);
 }
 assert.equal(mealType('subah 2 parathe','14:00'),'breakfast');
 assert.equal(inferMealTime('breakfast','breakfast','','14:00').time,'08:00');
 assert.equal(inferMealTime('at 7:30 pm','dinner','','11:00').time,'19:30');
});
test('unmatched food not silently replaced or counted',()=>{
 const r=parseLocalMeal('2 aloo paratha and 1 chai',foods);assert.equal(r.items.length,1);assert.equal(r.unmatched.length,1);
 const n=normalizeParsedMeal({items:[{id:'nonexistent',grams:100},{id:'local-14',grams:150}]},foods);
 assert.equal(n.unmatched.length,1);assert.equal(n.items.length,1);
});
test('meal totals and glucose model inputs require no glucose readings',()=>{
 const {items}=parseLocalMeal('2 roti and 1 bowl dal and 1 bowl curd',foods);
 assert.equal(items.length,3);
 const sums=calculateMeal(items);assert.ok(sums.carbs.total>0);assert.equal(sums.carbs.known,3);
 const data=makeModelInput(profile,items,'lunch','13:00');
 assert.equal(data.id,'peak_rise_A');assert.equal(data.input.baseline_glucose,undefined);assert.equal(data.input.conditions,undefined);
 assert.ok(Math.abs(data.input.bmi-mealBmi(profile))<1e-8);
 const cfg=manifest.models[data.id], result=predict(read(cfg.catboost_json),cfg,data.input);
 assert.ok(Number.isFinite(result.upper));assert.ok(result.upper>=result.lower);
 const other=makeModelInput({...profile,conditions:['Kidney disease']},items,'lunch','13:00');
 assert.deepEqual(data,other);
});
test('lab profile optional, never substitutes old reading for immediate baseline',()=>{
 const {items}=parseLocalMeal('2 roti and 1 bowl dal',foods);
 const a=makeModelInput({...profile,fastingGlucose:110,hba1c:6.2},items,'lunch','13:00');assert.equal(a.id,'peak_rise_A');
 const c=makeModelInput({...profile,fastingGlucose:110,hba1c:6.2,labVerified:true},items,'lunch','13:00');assert.equal(c.id,'peak_rise_C');assert.equal(c.input.baseline_glucose,undefined);
 assert.ok(makeModelInput({...profile,researchConsent:false},items,'lunch','13:00').reason);
 assert.ok(makeModelInput({...profile,age:15},items,'lunch','13:00').reason);
 assert.ok(makeModelInput(profile,[{food:{nutrients:{energy:100}},grams:100}],'lunch','13:00').reason);
});
test('Gemini parser requires consent and returns validated structured references',async()=>{
 const oldFetch=globalThis.fetch,oldKey=process.env.GEMINI_API_KEY,oldModel=process.env.GEMINI_MODEL,oldCode=process.env.GEMINI_ACCESS_CODE;
 process.env.GEMINI_API_KEY='mock';process.env.GEMINI_MODEL='gemini-test-flash';delete process.env.GEMINI_ACCESS_CODE;
 try{
  assert.equal((await chat(new Request('http://local/api/chat',{method:'POST',body:JSON.stringify({mode:'meal',text:'chai'})}))).status,400);
  globalThis.fetch=async(u,o)=>{const body=JSON.parse(o.body);assert.equal(body.generationConfig.responseMimeType,'application/json');assert.ok(body.contents[0].parts[0].text.includes('chai'));return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({items:[{id:'local-63',grams:150,assumption:'1 cup'}],unmatched:[],mealType:'breakfast'})}]}}]})};
  const r=await chat(new Request('http://local/api/chat',{method:'POST',body:JSON.stringify({mode:'meal',consent:true,text:'chai',catalog:[{id:'local-63',name:'chai',serving:150}]})}));
  assert.equal(r.status,200);const data=await r.json();assert.equal(data.items[0].grams,150);assert.equal(data.mealType,'breakfast');
 }finally{globalThis.fetch=oldFetch;for(const [k,v] of Object.entries({GEMINI_API_KEY:oldKey,GEMINI_MODEL:oldModel,GEMINI_ACCESS_CODE:oldCode}))if(v===undefined)delete process.env[k];else process.env[k]=v}
});
