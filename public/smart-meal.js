import {scaleNutrients,summarizeMeals} from './nutrients.js';
const validTypes=['breakfast','lunch','dinner','snack'];
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const aliases=[
 ['local-4','paratha|parathas|parathe|parantha|paranthas|paranthe|पराठा|पराठे'],['local-3','roti|rotis|chapati|chapatis|phulka|रोटी|रोटियां|रोटियाँ'],['local-63','masala chai|milk tea|chai|tea|चाय'],['local-64','black coffee|coffee|कॉफी'],['local-65','orange juice|संतरे का जूस'],['local-66','cola|coke|soft drink'],['local-54','peanut butter'],['local-25','tofu'],['local-21','greek yogurt'],['local-40','sweet potato|शकरकंद'],['local-39','boiled potato|potato|आलू'],['local-35','broccoli|ब्रोकोली'],['local-36','carrot|गाजर'],['local-37','cucumber|खीरा'],['local-38','tomato|टमाटर'],['local-34','spinach|palak|पालक'],['local-60','marie biscuit'],['local-14','toor dal|arhar dal|dal|daal|दाल'],['local-15','moong dal|मूंग दाल'],['local-17','rajma|राजमा'],['local-16','chana|छोले|chole'],['local-1','basmati rice|white rice|rice|chawal|चावल'],['sr-20037','brown rice'],['local-41','mixed vegetable sabzi|sabzi|sabji|vegetable curry|सब्जी|सब्ज़ी'],['local-42','palak paneer|पालक पनीर'],['local-19','paneer|पनीर'],['local-22','toned milk|milk|doodh|दूध'],['local-20','curd|yogurt|dahi|दही'],['local-23','buttermilk|chaas|छाछ'],['local-26','boiled egg|eggs|egg|अंडा|अंडे'],['local-29','chicken curry'],['local-28','chicken breast|chicken'],['local-5','idli|idlis|इडली'],['local-6','dosa|dosas|डोसा'],['local-7','poha|पोहा'],['local-8','upma|उपमा'],['local-9','oats|oatmeal|ओट्स'],['local-11','whole wheat bread|brown bread'],['local-12','white bread|bread'],['local-59','samosa|samosas|समोसा'],['local-60','biscuits|biscuit|बिस्कुट'],['sr-9003','apple|apples|seb|सेब'],['sr-9040','banana|bananas|kela|केला|केले'],['sr-9176','mango|aam|आम'],['sr-9200','orange|oranges|संतरा'],['sr-9139','guava|amrood|अमरूद'],['sr-12061','almonds|badam|बादाम'],['sr-12155','walnuts|akhrot|अखरोट'],['local-43','salad|सलाद'],['local-57','ghee|घी'],['local-67','coconut water|nariyal pani|नारियल पानी']
];
const servingOverrides={'sr-9003':180,'sr-9040':120,'sr-9176':165,'sr-9200':150,'sr-9139':100,'sr-12061':28,'sr-12155':28,'sr-20037':150};
const numberWords={'one':1,'two':2,'three':3,'four':4,'five':5,'half':0.5,'ek':1,'do':2,'teen':3,'char':4,'aadha':0.5,'एक':1,'दो':2,'तीन':3,'चार':4,'आधा':0.5,'आधी':0.5};
const normalized=s=>String(s||'').toLowerCase().replace(/[०-९]/g,c=>String('०१२३४५६७८९'.indexOf(c))).normalize('NFC');
export function mealType(text='',time='12:00'){
 const t=normalized(text);
 if(/breakfast|nashta|subah|सुबह|नाश्ता/.test(t))return 'breakfast';
 if(/lunch|dopahar|दोपहर/.test(t))return 'lunch';
 if(/dinner|raat|रात/.test(t))return 'dinner';
 if(/snack|evening|shaam|शाम/.test(t))return 'snack';
 const h=Number(time.split(':')[0]);return h<11?'breakfast':h<16?'lunch':h<19?'snack':'dinner';
}
export function inferMealTime(text,type,explicit='',now='12:00'){
 if(/^([01]\d|2[0-3]):[0-5]\d$/.test(explicit))return {time:explicit,note:'Selected time'};
 const t=normalized(text),match=t.match(/(?:^|\s)(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/u);
 if(match&&Number(match[1])>=1&&Number(match[1])<=12){let h=Number(match[1])%12+(match[3]==='pm'?12:0);return {time:String(h).padStart(2,'0')+':'+(match[2]||'00'),note:'Time from description'}}
 const clock=t.match(/(?:at\s+|@\s*)([01]?\d|2[0-3]):([0-5]\d)\b/);
 if(clock)return {time:clock[1].padStart(2,'0')+':'+clock[2],note:'Time from description'};
 if(type!==mealType('',now))return {time:{breakfast:'08:00',lunch:'13:00',snack:'16:30',dinner:'19:30'}[type]||now,note:'Assumed meal time; adjust in meal options'};
 return {time:now,note:'Current time assumed'};
}
export function mealBmi(profile){
 return positive(profile?.height)&&positive(profile?.weight)?profile.weight/(profile.height/100)**2:null;
}
export function profileReady(profile){
 return positive(profile?.age)&&profile.age>=18&&profile.age<=100&&positive(profile.height)&&positive(profile.weight)&&['F','M'].includes(profile.gender)&&mealBmi(profile)>=10&&mealBmi(profile)<=80;
}
function catalogServing(food){return servingOverrides[food.id]||food.serving||100}
export function parseLocalMeal(text,foods){
 const t=normalized(text).replace(/\b(?:and|aur|with)\b|और|साथ में|[,;\n+&]+/gu,'|');
 const items=[],unmatched=[];
 for(const part of t.split('|').map(x=>x.trim()).filter(Boolean)){
  const matches=aliases.flatMap(([id,words])=>words.split('|').map(alias=>({id,alias,index:part.indexOf(alias)}))).filter(x=>x.index>=0).sort((a,b)=>b.alias.length-a.alias.length);
  let best=matches[0];
  if(!best){const custom=foods.find(f=>normalized(f.name)===part);if(custom)best={id:custom.id,alias:part,index:0}}
  const food=best&&foods.find(f=>f.id===best.id);
  if(!food){unmatched.push(part);continue}
  // A second disjoint food mention must be clarified rather than silently ignored.
  if(matches.some(x=>x.id!==best.id&&(x.index>=best.index+best.alias.length||x.index+x.alias.length<=best.index))){unmatched.push(part);continue}
  const qtyText=part.slice(0,best.index).trim();
  if((best.id==='local-4'&&/aloo|potato|gobi|stuffed|पनीर|आलू|गोभी/.test(part))||/biryani|pakora|pakoda|butter masala|fried rice|smoothie|milkshake|sandwich|burger|pizza|कचौड़ी|बिरयानी/.test(part)){unmatched.push(part);continue}
  const token=qtyText.match(/(?:^|\s)(\d+(?:\.\d+)?|one|two|three|four|five|half|ek|do|teen|char|aadha|एक|दो|तीन|चार|आधा|आधी)\s*(g|grams?|kg|ml|cup|cups|bowl|bowls|glass|slices?|कटोरी|कप|ग्राम|पीस|pieces?)?\s*$/u);
  const after=part.slice(best.index+best.alias.length).trim().match(/^(\d+(?:\.\d+)?)\s*(g|grams?|kg|ml|ग्राम)(?:\s|$)/u);
  const q=after?Number(after[1]):token?(numberWords[token[1]]??Number(token[1])):1;
  const unit=after?.[2]||token?.[2]||'serving';
  const direct= ['g','gram','grams','ग्राम','kg'].includes(unit);
  const g=direct?q*(unit==='kg'?1000:1):unit==='ml'?q:q*catalogServing(food);
  if(!positive(g)||g>2000){unmatched.push(part);continue}
  items.push({food,grams:Math.round(g*10)/10,assumption:direct?'Reported weight':unit==='ml'?'Approximate mL-to-gram conversion; review':token?`${q} × reference serving (${catalogServing(food)} g each)`:`Assumed one reference serving (${catalogServing(food)} g)`});
 }
 return {items,unmatched};
}
export function normalizeParsedMeal(result,foods){
 const items=[],unmatched=Array.isArray(result?.unmatched)?result.unmatched.filter(x=>typeof x==='string').slice(0,16):[];
 for(const row of Array.isArray(result?.items)?result.items.slice(0,16):[]){
  const food=foods.find(f=>f.id===row.id);
  if(!food||!positive(row.grams)||row.grams>2000){unmatched.push(String(row.label||row.id||'Unrecognized food').slice(0,100));continue}
  items.push({food,grams:Math.round(row.grams*10)/10,assumption:String(row.assumption||'AI-estimated portion; verify against your meal.').slice(0,180)});
 }
 return {items,unmatched};
}
export function calculateMeal(items){
 return summarizeMeals(items.map(({food,grams})=>({nutrients:scaleNutrients(food.nutrients,grams)})));
}
export function makeModelInput(profile,items,type,time){
 if(!profileReady(profile)||profile.researchConsent!==true)return {reason:'Complete the adult profile and opt in to the experimental model. Nutrition tracking works without it.'};
 if(!items.length||!validTypes.includes(type)||!/^\d\d:\d\d$/.test(time))return {reason:'A complete meal and a meal time are needed.'};
 const sum=calculateMeal(items),features={calories:'energy',carbs:'carbs',protein:'protein',fat:'fat',fiber:'fiber'};
 const input={};
 for(const [k,v] of Object.entries(features)){
  if(sum[v].known!==items.length)return {reason:'Some required nutrient values are unavailable; a glucose estimate would be misleading.'};
  input[k]=sum[v].total;
 }
 if(input.calories>2000||input.carbs>300||input.protein>200||input.fat>200||input.fiber>100)return {reason:'Meal nutrients fall outside the research input limits.'};
 const [h,m]=time.split(':').map(Number);
 if(h>23||m>59)return {reason:'Check the meal time.'};
 Object.assign(input,{age:profile.age,gender:profile.gender,bmi:mealBmi(profile),hour:h+m/60,meal_type:type});
 // A historical/random glucose measurement is never substituted for pre-meal glucose.
 const lab=profile.labVerified===true&&positive(profile.hba1c)&&profile.hba1c>=2&&profile.hba1c<=20&&positive(profile.fastingGlucose)&&profile.fastingGlucose>=40&&profile.fastingGlucose<=400;
 if(lab)Object.assign(input,{hba1c:profile.hba1c,fasting_glucose:profile.fastingGlucose});
 return {id:'peak_rise_'+(lab?'C':'A'),input};
}
export function mealIdeas(items){
 const cats=new Set(items.map(x=>x.food.category));
 const ideas=[];
 if(!cats.has('Vegetables'))ideas.push('Consider adding a vegetable you enjoy for variety and additional nutrients.');
 if(!cats.has('Protein')&&!cats.has('Pulses')&&!cats.has('Dairy'))ideas.push('Think about including a protein-rich food that fits your preferences and any existing care plan.');
 if(cats.has('Beverages'))ideas.push('Check the drink’s added-sugar information or preparation; the recipe can change its nutrient values.');
 if(!ideas.length)ideas.push('You have a mix of food groups. Keep a varied, satisfying meal pattern and review the portion assumptions.');
 return ideas;
}
