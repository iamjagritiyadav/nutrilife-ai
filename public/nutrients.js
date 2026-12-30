export const NUTRIENTS=[
 ['energy','Energy','kcal','Macro'],['protein','Protein','g','Macro'],['carbs','Carbohydrates','g','Macro'],['fat','Total fat','g','Macro'],['fiber','Fiber','g','Macro'],['sugars','Total sugars','g','Macro'],['satfat','Saturated fat','g','Macro'],['mono','Monounsaturated fat','g','Macro'],['poly','Polyunsaturated fat','g','Macro'],['transfat','Trans fat','g','Macro'],['cholesterol','Cholesterol','mg','Macro'],['water','Food water','g','Macro'],
 ['vitA','Vitamin A (RAE)','µg','Vitamin'],['vitC','Vitamin C','mg','Vitamin'],['vitD','Vitamin D (D2+D3)','µg','Vitamin'],['vitE','Vitamin E','mg','Vitamin'],['vitK','Vitamin K','µg','Vitamin'],['b1','Thiamin (B1)','mg','Vitamin'],['b2','Riboflavin (B2)','mg','Vitamin'],['b3','Niacin (B3)','mg','Vitamin'],['b5','Pantothenic acid (B5)','mg','Vitamin'],['biotin','Biotin (B7)','µg','Vitamin'],['b6','Vitamin B6','mg','Vitamin'],['b12','Vitamin B12','µg','Vitamin'],['folate','Folate, total','µg','Vitamin'],['choline','Choline','mg','Vitamin'],
 ['calcium','Calcium','mg','Mineral'],['iron','Iron','mg','Mineral'],['magnesium','Magnesium','mg','Mineral'],['phosphorus','Phosphorus','mg','Mineral'],['potassium','Potassium','mg','Mineral'],['sodium','Sodium','mg','Mineral'],['zinc','Zinc','mg','Mineral'],['selenium','Selenium','µg','Mineral'],['copper','Copper','mg','Mineral'],['manganese','Manganese','mg','Mineral'],['iodine','Iodine','µg','Mineral'],['chloride','Chloride','mg','Mineral'],['chromium','Chromium','µg','Mineral'],['molybdenum','Molybdenum','µg','Mineral']
];
export function scaleNutrients(nutrients, grams){
 if(!Number.isFinite(grams)||grams<=0||grams>100000)throw Error('Enter a valid positive portion weight.');
 return Object.fromEntries(NUTRIENTS.flatMap(([key])=>typeof nutrients[key]==='number'&&Number.isFinite(nutrients[key])&&nutrients[key]>=0?[[key,nutrients[key]*grams/100]]:[]));
}
export function summarizeMeals(meals){
 return Object.fromEntries(NUTRIENTS.map(([key])=>{
  const values=meals.map(m=>m.nutrients[key]).filter(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0);
  return [key,{total:values.length?values.reduce((s,x)=>s+x,0):null,known:values.length,count:meals.length}];
 }));
}
