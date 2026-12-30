// USDA FoodData Central. Preserve missing nutrients; never substitute zero.
const fields={
 1008:['energy','kcal'],2047:['energy','kcal'],2048:['energy','kcal'],1003:['protein','g'],1005:['carbs','g'],1004:['fat','g'],1079:['fiber','g'],2000:['sugars','g'],1258:['satfat','g'],1292:['mono','g'],1293:['poly','g'],1257:['transfat','g'],1253:['cholesterol','mg'],1051:['water','g'],
 1106:['vitA','ug'],1162:['vitC','mg'],1114:['vitD','ug'],1109:['vitE','mg'],1185:['vitK','ug'],1165:['b1','mg'],1166:['b2','mg'],1167:['b3','mg'],1170:['b5','mg'],1176:['biotin','ug'],1180:['choline','mg'],1175:['b6','mg'],1178:['b12','ug'],1177:['folate','ug'],
 1087:['calcium','mg'],1089:['iron','mg'],1090:['magnesium','mg'],1091:['phosphorus','mg'],1092:['potassium','mg'],1093:['sodium','mg'],1095:['zinc','mg'],1103:['selenium','ug'],1098:['copper','mg'],1101:['manganese','mg']
};
export function normalizeFood(food){
 const ns={};let energyStandard=false;
 for(const row of food.foodNutrients||[]){
  const id=row.nutrientId??row.nutrient?.id;
  const nutrientName=String(row.nutrientName??row.nutrient?.name??'').toLowerCase().trim();
  const extra={'iodine, i':['iodine','ug'],'chloride, cl':['chloride','mg'],'chromium, cr':['chromium','ug'],'molybdenum, mo':['molybdenum','ug']};
  const pair=fields[id]||extra[nutrientName];if(!pair)continue;
  const [name,unit]=pair;const actual=String(row.unitName??row.nutrient?.unitName??'').toLowerCase().replace(/[µμ]/g,'u');
  const value=row.value??row.amount;
  if(actual!==unit||typeof value!=='number'||!Number.isFinite(value)||value<0)continue;
  if(name==='energy'){
    if(id===1008){ns.energy=value;energyStandard=true}
    else if(!energyStandard&&ns.energy===undefined)ns.energy=value;
  }else if(ns[name]===undefined)ns[name]=value;
 }
 return {id:'fdc-'+food.fdcId,fdcId:food.fdcId,name:food.description,category:food.foodCategory?.description||food.foodCategory||'USDA foods',serving:100,servingLabel:'100 g',diet:'Not verified',allergens:[],source:'USDA FoodData Central · '+(food.dataType||'Food data'),nutrients:ns};
}
export async function GET(request){
 const url=new URL(request.url),query=url.searchParams.get('q')?.trim(),id=url.searchParams.get('id');
 if(!query&&!id)return Response.json({error:'Enter a food name.'},{status:400});
 if(id&&!/^\d{1,12}$/.test(id)||query&&query.length>100)return Response.json({error:'Invalid food query.'},{status:400});
 const key=process.env.USDA_API_KEY||'DEMO_KEY';
 try{
  let endpoint='https://api.nal.usda.gov/fdc/v1/';
  let options={signal:AbortSignal.timeout(15000)};
  if(id)endpoint+='food/'+id+'?api_key='+encodeURIComponent(key);
  else{
   endpoint+='foods/search?api_key='+encodeURIComponent(key);
   options={...options,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query,pageSize:15,dataType:['Foundation','SR Legacy','Survey (FNDDS)']})};
  }
  const response=await fetch(endpoint,options);
  if(!response.ok)return Response.json({error:response.status===429?'USDA search quota reached. Set USDA_API_KEY in Vercel or use a local food.':'USDA food lookup unavailable. Try the local catalog or enter a food label.'},{status:response.status===429?429:502});
  const data=await response.json();
  return Response.json(id?{food:normalizeFood(data)}:{foods:(data.foods||[]).map(normalizeFood)},{headers:{'Cache-Control':'public, max-age=300'}});
 }catch{return Response.json({error:'USDA search could not connect. Local catalog and manual nutrition entry are available.'},{status:502})}
}
