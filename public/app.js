import {NUTRIENTS,scaleNutrients,summarizeMeals} from './nutrients.js';
import {predict} from './inference.js';
import {parseLocalMeal,normalizeParsedMeal,calculateMeal,mealBmi,profileReady,makeModelInput,mealType,inferMealTime,mealIdeas} from './smart-meal.js';
const $=s=>document.querySelector(s);
const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,dec=1)=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('en-IN',{maximumFractionDigits:dec}):'—';
const fnum=(v,dec=1)=>typeof v==='number'&&Number.isFinite(v)?fmt(v,dec):'Not recorded';
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const shiftDay=(day,offset)=>{const d=new Date(day+'T12:00:00');d.setDate(d.getDate()+offset);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const timeNow=()=>new Date().toTimeString().slice(0,5);
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const titleCase=s=>s?String(s)[0].toUpperCase()+String(s).slice(1):'';
const pages=[['overview','▦','Daily wellness'],['profile','◈','My profile'],['food','◉','Food diary'],['nutrition','▤','Nutrient analysis'],['settings','⚙','Settings']];
const allPages=[...pages,['glucose','◈','Measured glucose'],['research','⌁','Model research'],['lifestyle','◴','Lifestyle'],['reports','▧','Lab reports']];
const icons={Grains:'🌾',Pulses:'🌱',Dairy:'🥛',Protein:'🍳',Vegetables:'🥬',Fruits:'🍎','Nuts & Seeds':'🥜',Fats:'🫒',Snacks:'🥨',Beverages:'☕',Supplements:'🥣','USDA foods':'🥗',Custom:'🥗'};
const foodIcon=f=>icons[f.category]||'🥗';
const foodDb=await fetch('/data/foods.json').then(r=>r.json());
const manifest=await fetch('/manifest.json').then(r=>r.json());
const metrics=await fetch('/data/metrics.json').then(r=>r.json());
const fixtures=await fetch('/parity_tests.json').then(r=>r.json());
const key='nutrilife-ai-v2-state';
let day=today(),page='overview',selectedFood=null,query='',category='',foodSort='',dietFilter='',foodMode='local',usdaFoods=[],usdaStatus='',nutrientTab='All',researchVariant='A',researchTarget='peak_rise',researchValues={},researchResult=null,researchBusy=false,reportDraft=[],chatMessages=[],chatBusy=false,chatStatus=null,chatError='',accessCode='',reportError='',reportBusy=false;
const modelCache=new Map();
function blankState(mode='personal'){return {schema:2,mode,profile:{name:'My workspace'},meals:[],customFoods:[],glucose:[],lifestyle:[],reports:[],mealAssessments:[]}}
function makeDemo(){
 const s=blankState('demo');s.profile.name='Sample workspace';
 const samples=[['sr-8120',45,'breakfast','08:00'],['sr-1211',200,'breakfast','08:05'],['sr-9040',110,'breakfast','08:10'],['sr-20445',175,'lunch','13:10'],['sr-16102',150,'lunch','13:10'],['sr-11458',100,'lunch','13:10'],['sr-1116',100,'lunch','13:15'],['sr-12061',25,'snack','16:10'],['sr-5064',120,'dinner','19:20'],['Chapati / roti (whole wheat)',80,'dinner','19:20']];
 for(let offset=-6;offset<=0;offset++){
  const date=shiftDay(today(),offset);
  samples.slice(0,offset===0?8:10).forEach(([name,grams,type,time],i)=>{
   const food=foodDb.find(x=>x.id===name||x.name===name);if(!food)return;
   const g=grams*(offset===0?1:[.88,1.03,.94,1.06,.89,1.05][offset+6]);
   s.meals.push({id:uid(),date,time,type,food,grams:g,nutrients:scaleNutrients(food.nutrients,g)});
  });
  s.lifestyle.push({id:uid(),date,time:'08:30',type:'water',value:offset===0?1200:1400+(offset+6)*50},{id:uid(),date,time:'07:30',type:'sleep',value:7+(offset%3)*.25},{id:uid(),date,time:'17:00',type:'activity',value:35+offset});
 }
 // Fictional readings are deliberately labelled as sample data, never measured user readings.
 s.glucose=[{id:uid(),date:today(),time:'07:50',value:103,context:'Before meal',note:'Illustrative example'},{id:uid(),date:today(),time:'10:00',value:128,context:'After meal',note:'Illustrative example'},{id:uid(),date:today(),time:'15:10',value:136,context:'After meal',note:'Illustrative example'}];
 return s;
}
function loadState(){try{const value=JSON.parse(localStorage.getItem(key));if(value?.schema===2&&Array.isArray(value.meals))return value}catch{}return blankState()}
let state=loadState();
function save(){try{localStorage.setItem(key,JSON.stringify(state))}catch{toast('Storage unavailable. Changes may not persist.');}}
let toastTimer;
function toast(message){const el=$('#toast');el.textContent=message;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3300)}
const mealsFor=(date=day)=>state.meals.filter(m=>m.date===date);
const lifestyleFor=(type,date=day)=>state.lifestyle.filter(x=>x.date===date&&x.type===type);
const glFor=(date=day)=>state.glucose.filter(x=>x.date===date).sort((a,b)=>a.time.localeCompare(b.time));
const totals=()=>summarizeMeals(mealsFor());
const total=(n)=>totals()[n]?.total;
const stat=(label,value,unit,icon,note)=>`<div class="card stat"><div class="stat-top"><span>${e(label)}</span><span class="stat-icon" aria-hidden="true">${icon}</span></div><div class="stat-value">${e(value)} <small>${e(unit)}</small></div><div class="stat-note">${e(note)}</div></div>`;
const intro=(title,desc,right='')=>`<div class="page-intro"><div><h2>${e(title)}</h2><p>${e(desc)}</p></div>${right}</div>`;
const cardHead=(title,desc='',right='')=>`<div class="card-head"><div><h2>${e(title)}</h2>${desc?`<p>${e(desc)}</p>`:''}</div>${right}</div>`;
const empty=s=>`<div class="empty">${e(s)}</div>`;
const field=(label,html,full=false)=>`<label class="field ${full?'full':''}"><span>${e(label)}</span>${html}</label>`;
const num=(name,value='',step='any',placeholder='',required=false,min='0',max='')=>`<input type="number" name="${e(name)}" value="${e(value)}" step="${step}" min="${min}" ${max!==''?`max="${max}"`:''} placeholder="${e(placeholder)}" ${required?'required':''}>`;
const textInput=(name,value='',placeholder='',required=false)=>`<input name="${e(name)}" value="${e(value)}" placeholder="${e(placeholder)}" ${required?'required':''}>`;
const select=(name,opts,val='')=>`<select name="${e(name)}">${opts.map(o=>{const [v,l]=Array.isArray(o)?o:[o,o];return `<option value="${e(v)}" ${String(v)===String(val)?'selected':''}>${e(l)}</option>`}).join('')}</select>`;
const button=(label,action,cls='',attrs='')=>`<button type="button" class="button ${cls}" data-action="${action}" ${attrs}>${e(label)}</button>`;
function dayBars(metric='energy'){
 const ds=Array.from({length:7},(_,i)=>shiftDay(day,i-6)).map(d=>({d,v:summarizeMeals(mealsFor(d))[metric].total}));
 const max=Math.max(1,...ds.map(x=>x.v||0));
 return `<div class="chart-bars" aria-label="Previous seven days">${ds.map(({d,v})=>`<div class="bar-item"><div class="bar-value">${v==null?'—':fmt(v,0)}</div><div class="bar-track"><div class="bar-fill ${d===day?'current':''}" style="height:${Math.max(0,(v||0)/max*100)}%"></div></div><small>${new Date(d+'T12:00:00').toLocaleDateString('en-IN',{weekday:'short'})}</small></div>`).join('')}</div>`;
}
function foodRow(m,remove=false){
 return `<div class="food-row"><span class="food-icon" aria-hidden="true">${foodIcon(m.food)}</span><span class="food-info"><strong>${e(m.food.name)}</strong><small>${fmt(m.grams)} g · ${e(titleCase(m.type))} · ${e(m.time)}</small></span><span class="value">${fmt(m.nutrients.energy,0)} <small>kcal</small></span>${remove?button('Remove','remove-entry','compact danger',`data-kind="meals" data-id="${e(m.id)}"`):''}</div>`;
}
function knownNote(x){return x.count===0?'No foods logged':x.known===x.count?'All logged foods have values':`${x.known}/${x.count} foods have values`}
function overview(){
 const s=totals(),energy=s.energy.total,p=s.protein.total,c=s.carbs.total,f=s.fat.total,macroEnergy=(p||0)*4+(c||0)*4+(f||0)*9;
 const proteinPct=macroEnergy?(p||0)*4/macroEnergy*100:0;const fatPct=macroEnergy?(f||0)*9/macroEnergy*100:0;
 const water=lifestyleFor('water').reduce((a,x)=>a+x.value,0),sleep=lifestyleFor('sleep').at(-1)?.value,activity=lifestyleFor('activity').reduce((a,x)=>a+x.value,0),recent=glFor().at(-1);
 return `${intro(state.mode==='demo'?'Your nutrition at a glance':'Your day, at a glance','Track what you eat, understand your nutrients, and keep your wellness history in one place.')}
 <div class="grid two"><section class="hero"><div><span class="hero-label">DAILY NUTRITION</span><h2>Fuel your day.</h2><p class="hero-sub">A clear, descriptive view of your food intake.</p><div class="hero-kcal">${fmt(energy,0)} <small>kcal</small></div><p class="hero-number-label">${e(knownNote(s.energy))}</p><button class="button lime compact" data-page="food">+ Add a meal</button></div><div class="hero-ring"><div class="donut" style="--p:${proteinPct}%;--pf:${proteinPct+fatPct}%;${macroEnergy===0?'background:#ffffff22':''}"><div class="donut-center"><strong>${mealsFor().length}</strong>food entries</div></div><div class="macro-legend"><span style="--macro:#cfe99e">Protein</span><span style="--macro:#e7c17a">Fat</span><span style="--macro:#76c5b2">Carbs</span></div></div></section>
 <div class="summary-grid">${stat('Protein',fmt(p),'g','◈',knownNote(s.protein))}${stat('Carbohydrates',fmt(c),'g','◉',knownNote(s.carbs))}${stat('Fat',fmt(f),'g','◐',knownNote(s.fat))}${stat('Fiber',fmt(s.fiber.total),'g','✦',knownNote(s.fiber))}</div></div>
 <div class="grid two section-gap"><section class="card">${cardHead('Energy intake','Seven-day logged totals, not a calorie target','<span class="pill">7 days</span>')}${dayBars()}</section><section class="card">${cardHead('Macronutrient composition','Share of energy from logged macronutrients')}<div class="macro-list">${[['Protein',p,4,'#8cb966'],['Carbohydrates',c,4,'#58a68e'],['Fat',f,9,'#dfba73']].map(([n,v,k,color])=>`<div><div class="macro-row"><span class="color-dot" style="--color:${color}"></span><span>${n}</span><b>${fmt(v)} g</b></div><div class="track"><i style="--color:${color};width:${macroEnergy?(v||0)*k/macroEnergy*100:0}%"></i></div></div>`).join('')}</div><p class="sub">Calculated using available macro values. Missing values are excluded.</p></section></div>
 <div class="grid four section-gap">${stat('Water',fmt(water/1000,2),'L','◍','Logged today')}${stat('Sleep',fmt(sleep),'h','☾','Latest entry')}${stat('Activity',fmt(activity,0),'min','◴','Logged duration')}${stat('Glucose',fmt(recent?.value,0),'mg/dL','◈',recent?state.mode==='demo'?'Illustrative sample':'Latest measured reading':'No reading logged')}</div>
 <div class="grid two section-gap"><section class="card">${cardHead('Recent food entries','Your latest items for the selected day','<button class="link-button" data-page="food">View diary →</button>')}${mealsFor().slice(-4).reverse().map(m=>foodRow(m)).join('')||empty('Add food to start your diary.')}</section><section class="card">${cardHead('Micronutrient visibility','How complete is your food information?','<button class="link-button" data-page="nutrition">View all →</button>')}<div class="mini-list">${['vitC','calcium','iron','potassium','vitD'].map(k=>{const n=NUTRIENTS.find(x=>x[0]===k),x=s[k];return `<div><span>${n[1]}</span><b>${x.total==null?'Not recorded':fmt(x.total)+' '+n[2]} <small class="muted">· ${x.known}/${x.count}</small></b></div>`}).join('')}</div><p class="sub">USDA reference foods include vitamins and minerals. Legacy recipes have approximate macros; unreported nutrients remain unknown.</p></section></div>`;
}
function localFoods(){return [...foodDb,...state.customFoods]}
function filteredLocal(){
 let items=localFoods().filter(f=>(!category||f.category===category)&&(!query||f.name.toLowerCase().includes(query.toLowerCase())||f.category.toLowerCase().includes(query.toLowerCase())));
 if(dietFilter)items=items.filter(f=>dietFilter==='veg'?['veg','vegan'].includes(f.diet):f.diet===dietFilter);
 if(foodSort)items.sort((a,b)=>(b.nutrients[foodSort]??-1)-(a.nutrients[foodSort]??-1));
 return items;
}
function currentFoods(){return foodMode==='usda'?usdaFoods:filteredLocal()}
function renderFoodResults(){
 const root=$('#food-results');if(!root)return;
 const foods=currentFoods();
 root.innerHTML=foods.length?foods.map(f=>`<button type="button" data-action="select-food" data-id="${e(f.id)}" class="food-option ${selectedFood?.id===f.id?'selected':''}"><span class="food-icon" aria-hidden="true">${foodIcon(f)}</span><span class="food-info"><strong>${e(f.name)}</strong><small>${e(f.category)} · ${Object.keys(f.nutrients).length} nutrient values</small></span><span class="value">${fmt(f.nutrients.energy,0)} kcal / 100g</span></button>`).join(''):empty(foodMode==='usda'?(usdaStatus||'Search USDA using a food name.'):'No foods match your search.');
 const el=$('#food-status');if(el)el.textContent=foodMode==='usda'?usdaStatus:`${foods.length} local food results · per 100 g`;
}
function previewFood(){
 const box=$('#food-selection');if(!box)return;
 if(!selectedFood){box.innerHTML=empty('Select a food to see portion estimates and add it to your diary.');return}
 const food=selectedFood;
 box.innerHTML=`<div class="stack"><div class="notice"><strong>${e(food.name)}</strong><br>${e(food.source)}${food.ndbNumber?' · <a href="https://www.ars.usda.gov/northeast-area/beltsville-md-bhnrc/beltsville-human-nutrition-research-center/methods-and-application-of-food-composition-laboratory/mafcl-site-pages/sr11-sr28" target="_blank" rel="noopener">SR28 source</a>':''}${food.fdcId?` · <a href="https://fdc.nal.usda.gov/food-details/${encodeURIComponent(food.fdcId)}/nutrients" target="_blank" rel="noopener">FDC record</a>`:''}<br>${food.allergens?.length?'Legacy allergen tags: '+e(food.allergens.join(', ')):'Allergen information not verified.'}</div><form id="meal-form" class="stack"><div class="form-grid">${field('Portion (grams)',num('grams',food.serving||100,'any','',true,'0.1','100000'))}${field('Meal',select('meal_type',['breakfast','lunch','snack','dinner'].map(x=>[x,titleCase(x)]),'lunch'))}${field('Time','<input name="time" type="time" value="'+timeNow()+'" required>')}${field('Logging date','<input type="date" value="'+day+'" readonly>')}</div><div class="preview-grid" id="portion-preview"></div><details class="details"><summary>View vitamins, minerals and additional nutrients</summary><div id="portion-micros" class="mini-list"></div></details><button class="button primary" type="submit">Add to diary</button></form><p class="sub">Portion estimates are calculated from per-100 g data. Unknown nutrients remain unknown.</p></div>`;
 updatePortion();
}
function updatePortion(){
 const el=$('#portion-preview');if(!el||!selectedFood)return;
 const grams=Number($('#meal-form [name=grams]').value);let ns={};try{ns=scaleNutrients(selectedFood.nutrients,grams)}catch{}
 const micro=$('#portion-micros');if(micro)micro.innerHTML=NUTRIENTS.slice(7).map(([k,n,u])=>'<div><span>'+e(n)+'</span><b>'+fmt(ns[k],3)+' '+e(u)+'</b></div>').join('');
 el.innerHTML=NUTRIENTS.slice(0,7).map(([k,n,u])=>`<div><small>${n}</small><b>${fmt(ns[k],k==='energy'?0:1)} <span class="unit">${u}</span></b></div>`).join('');
}
function foodPage(){
 const meals=mealsFor(),s=totals();
 return `${intro('Food diary','Search foods, weigh your portions, and log breakfast, lunch, snacks or dinner.')}
 <div class="grid two"><section class="card">${cardHead('Find a food','Indian staples, USDA reference foods, or live FoodData Central')}<div class="tab-row"><button class="tab ${foodMode==='local'?'active':''}" data-action="food-mode" data-mode="local">Local catalog</button><button class="tab ${foodMode==='usda'?'active':''}" data-action="food-mode" data-mode="usda">USDA database</button></div><form id="food-search-form" class="stack section-gap"><div class="search-row"><input id="food-query" class="search-input" placeholder="Search rice, dal, apple..." value="${e(query)}" aria-label="Search foods"><button class="button primary" type="submit">Search</button></div>${foodMode==='local'?'<div class="form-grid">'+field('Category',select('food-category',[['','All categories'],...[...new Set(localFoods().map(f=>f.category))].map(x=>[x,x])],category))+field('Explore by nutrient',select('food-sort',[['','Catalog order'],['protein','Protein'],['fiber','Fiber'],['calcium','Calcium'],['iron','Iron'],['vitC','Vitamin C'],['potassium','Potassium']],foodSort))+field('Legacy diet tag (unverified)',select('food-diet',[['','All / unverified'],['vegan','Vegan tag'],['veg','Vegetarian tag'],['egg','Egg tag'],['nonveg','Non-vegetarian tag']],dietFilter),true)+'</div>':''}</form><p class="sub" id="food-status"></p><div id="food-results" class="food-results section-gap"></div></section><section class="card">${cardHead('Portion & nutrition','Review available nutrients before logging')}<div id="food-selection"></div></section></div>
 <section class="card section-gap">${cardHead('Daily meal log',`${meals.length} items · ${fmt(s.energy.total,0)} kcal recorded`)}${meals.length?['breakfast','lunch','snack','dinner'].map(type=>{const list=meals.filter(m=>m.type===type);return list.length?`<h3 class="section-gap">${titleCase(type)}</h3>${list.map(m=>foodRow(m,true)).join('')}`:''}).join(''):empty('No food recorded for this day.')}</section>
 <section class="card section-gap"><details class="details"><summary>+ Add a custom food from a nutrition label</summary><p class="sub">Enter per-100 g values exactly from the label. Leave unavailable values blank.</p><form id="custom-food-form" class="stack section-gap">${field('Food name',textInput('name','','e.g. homemade recipe / packaged food',true))}<div class="form-grid three">${NUTRIENTS.map(([k,n,u])=>field(n+' ('+u+')',num(k,'','any','Not available'))).join('')}</div><button type="submit" class="button primary">Save to local catalog</button></form></details></section>`;
}
function nutrition(){
 const s=totals();const visible=NUTRIENTS.filter(n=>nutrientTab==='All'||n[3]===nutrientTab);
 const known=NUTRIENTS.filter(([k])=>s[k].known>0).length;
 return `${intro('Nutrient analysis','Track macro and micronutrient intake with transparent data completeness.')}
 <div class="grid four">${stat('Energy',fmt(s.energy.total,0),'kcal','◉',knownNote(s.energy))}${stat('Protein',fmt(s.protein.total),'g','◈',knownNote(s.protein))}${stat('Fiber',fmt(s.fiber.total),'g','✦',knownNote(s.fiber))}${stat('Nutrients recorded',known,'/ '+NUTRIENTS.length,'▤','At least one food has a value')}</div>
 <div class="grid two section-gap"><section class="card">${cardHead('Protein over time','Seven-day logged totals (g)')}${dayBars('protein')}</section><section class="card">${cardHead('Fiber over time','Seven-day logged totals (g)')}${dayBars('fiber')}</section></div>
 <section class="card section-gap">${cardHead('Nutrient breakdown','Totals may be partial when food records have missing data.')}<div class="tab-row">${['All','Macro','Vitamin','Mineral'].map(t=>`<button class="tab ${nutrientTab===t?'active':''}" data-action="nutrient-tab" data-tab="${t}">${t==='Macro'?'Macros':t==='Vitamin'?'Vitamins':t==='Mineral'?'Minerals':'All nutrients'}</button>`).join('')}</div><div class="table-scroll section-gap"><table><thead><tr><th>Nutrient</th><th>Known intake</th><th>Food entries with data</th><th>Completeness</th></tr></thead><tbody>${visible.map(([k,n,u])=>{const x=s[k];return `<tr><td><strong>${e(n)}</strong><br><span class="unit">${u}</span></td><td>${x.total==null?'<span class="table-muted">Not recorded</span>':fmt(x.total,2)+' '+u}</td><td>${x.known} / ${x.count}</td><td><span class="pill ${x.count&&x.known===x.count?'':'gray'}">${x.count&&x.known===x.count?'Complete':x.known?'Partial':'Unknown'}</span></td></tr>`}).join('')}</tbody></table></div></section><section class="card section-gap">${cardHead('Explore nutrient-rich entries','Sort foods by recorded nutrient amount, not personalized dietary recommendations.')}<div class="mini-list">${mealsFor().slice().sort((a,b)=>(b.nutrients.protein||0)-(a.nutrients.protein||0)).slice(0,5).map(m=>`<div><span>${e(m.food.name)}</span><b>${fmt(m.nutrients.protein)} g protein</b></div>`).join('')||empty('Log food to see contributors.')}</div><p class="sub">Unknown values are not zero. Use USDA search or a verified label for vitamins and minerals.</p></section>`;
}
function glucose(){
 const logs=glFor(),latest=logs.at(-1);
 return `${intro('Glucose journal','Keep a separate history of values obtained from your own glucose measurement device.')}
 <div class="grid two"><section class="card">${cardHead(state.mode==='demo'?'Illustrative glucose readings':'Measured glucose readings','Selected day · no AI-generated values','<span class="pill gray">Journal</span>')}<div class="row between"><div><div class="stat-value">${fmt(latest?.value,0)} <small>mg/dL</small></div><p class="sub">Latest ${state.mode==='demo'?'sample':'logged'} reading</p></div><span class="pill">${logs.length} entries</span></div><canvas id="glucose-chart" class="chart-canvas" role="img" aria-label="Glucose readings over time"></canvas></section><section class="card">${cardHead('Log a reading','Enter a measured value; never use an AI estimate here.')}<form id="glucose-form" class="stack"><div class="form-grid">${field('Glucose (mg/dL)',num('value','','any','Measured value',true,'0.1','2000'))}${field('Context',select('context',['Before meal','After meal','Fasting','Bedtime','Other']))}${field('Time','<input type="time" name="time" value="'+timeNow()+'" required>')}${field('Date','<input type="date" value="'+day+'" readonly>')}</div>${field('Optional note',textInput('note','','e.g. device or context'))}<button type="submit" class="button primary">Save reading</button></form><p class="sub">This journal does not interpret results or provide diagnosis or treatment.</p></section></div>
 <section class="card section-gap">${cardHead('Reading history','For the selected date')}${logs.length?`<div class="table-scroll"><table><thead><tr><th>Time</th><th>Reading</th><th>Context</th><th>Note</th><th></th></tr></thead><tbody>${logs.map(x=>`<tr><td>${e(x.time)}</td><td><strong>${fmt(x.value)} mg/dL</strong></td><td>${e(x.context)}</td><td>${e(x.note||'—')}</td><td>${button('Remove','remove-entry','compact danger',`data-kind="glucose" data-id="${e(x.id)}"`)}</td></tr>`).join('')}</tbody></table></div>`:empty('No readings logged.')}</section><div class="notice warn section-gap">The separate Research lab is an experimental population-model demonstration. Its output must never be entered into this journal as a measured reading.</div>`;
}
function drawGlucose(){
 const canvas=$('#glucose-chart');if(!canvas)return;
 const r=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1,W=Math.max(250,r.width),H=210;
 canvas.width=W*dpr;canvas.height=H*dpr;
 const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.clearRect(0,0,W,H);
 const data=glFor();if(!data.length){ctx.fillStyle='#74877a';ctx.font='13px sans-serif';ctx.textAlign='center';ctx.fillText('No readings for this date',W/2,H/2);return}
 const values=data.map(x=>x.value);const low=Math.max(0,Math.floor((Math.min(...values)-12)/10)*10),high=Math.max(low+30,Math.ceil((Math.max(...values)+12)/10)*10),pad={l:42,r:20,t:13,b:35};
 const y=v=>pad.t+(1-(v-low)/(high-low))*(H-pad.t-pad.b),x=i=>pad.l+(data.length>1?i/(data.length-1):.5)*(W-pad.l-pad.r);
 ctx.strokeStyle='#e6ebe2';ctx.fillStyle='#74877a';ctx.font='10px sans-serif';ctx.textAlign='right';
 for(let i=0;i<=4;i++){const v=low+(high-low)*i/4;ctx.beginPath();ctx.moveTo(pad.l,y(v));ctx.lineTo(W-pad.r,y(v));ctx.stroke();ctx.fillText(String(Math.round(v)),pad.l-7,y(v)+3)}
 ctx.strokeStyle='#438b70';ctx.lineWidth=2.4;ctx.beginPath();data.forEach((v,i)=>i?ctx.lineTo(x(i),y(v.value)):ctx.moveTo(x(i),y(v.value)));ctx.stroke();
 data.forEach((v,i)=>{ctx.fillStyle='#27644f';ctx.beginPath();ctx.arc(x(i),y(v.value),4,0,Math.PI*2);ctx.fill();if(i===0||i===data.length-1||data.length<=6){ctx.fillStyle='#74877a';ctx.textAlign='center';ctx.fillText(v.time,x(i),H-10)}});
}
const researchFields={calories:['Meal energy (kcal)',0,2000],carbs:['Carbohydrates (g)',0,300],protein:['Protein (g)',0,200],fat:['Fat (g)',0,200],fiber:['Fiber (g)',0,100],age:['Age (years)',18,100],bmi:['BMI (kg/m²)',10,80],hour:['Meal hour (0–23.99)',0,23.99],baseline_glucose:['Hypothetical premeal glucose (mg/dL)',40,400],hba1c:['Hypothetical HbA1c (%)',2,20],fasting_glucose:['Hypothetical fasting glucose (mg/dL)',40,400]};
const researchNames={A:'Basic',B:'Premeal glucose',C:'Lab profile',D:'Full profile'};
function research(){
 const id=researchTarget+'_'+researchVariant,conf=manifest.models[id],m=metrics.models[id];
 const input={...fixtures[id].input,...researchValues};
 return `<div class="research-banner"><div><h3>Glucose response research lab</h3><p>Explore how the trained CatBoost models respond to hypothetical meal profiles. This small-cohort model is not clinically validated and cannot measure your glucose. Do not use the output to decide what is safe to eat, change medication or replace a measurement.</p></div><span class="badge-large">RESEARCH ONLY</span></div>
 <div class="grid two"><section class="card">${cardHead('Hypothetical scenario','Pre-filled with aggregate software-test values, not your profile.')}<div class="form-grid">${field('Research target',select('research-target',[['peak_rise','Peak rise over 120 min'],['iauc_120','Positive 2-hour iAUC']],researchTarget))}${field('Input configuration',select('research-variant',Object.entries(researchNames).map(([v,l])=>[v,v+' — '+l]),researchVariant))}</div><form id="research-form" class="stack section-gap"><div class="form-grid three">${conf.features.map(f=>{if(f==='gender')return field('Dataset sex category',select(f,conf.preprocessing.categories[0],input[f]));if(f==='meal_type')return field('Meal type',select(f,conf.preprocessing.categories[1].map(x=>[x,titleCase(x)]),input[f]));const [l,min,max]=researchFields[f];return field(l,num(f,typeof input[f]==='number'?Number(input[f].toFixed(5)):input[f],'any','',true,String(min),String(max)))}).join('')}</div><label class="field inline"><input type="checkbox" name="research_consent" required class="check">I understand this is a hypothetical research simulation, not a personal medical prediction.</label><div class="row"><button type="submit" class="button primary" ${researchBusy?'disabled':''}>${researchBusy?'Running model…':'Run research model'}</button>${button('Reset scenario','reset-research','compact')}</div></form><p class="sub">Input bounds are engineering safeguards, not clinical ranges or evidence of applicability.</p></section>
 <section class="card">${cardHead('Simulation output','Local inference using your exported CatBoost model','<span class="pill amber">Experimental</span>')}
 <div id="research-output">${researchResult&&researchResult.id===id?`<div class="research-score"><h3>Hypothetical ${researchTarget==='peak_rise'?'maximum rise':'positive iAUC'}</h3><strong>${fmt(researchResult.estimate,0)} <small class="unit">${e(conf.unit)}</small></strong><div class="range">${fmt(researchResult.lower,0)} – ${fmt(researchResult.upper,0)} ${e(conf.unit)}</div><p class="sub">Empirical error interval; not a guaranteed prediction interval.</p></div>`:empty('Review the scenario and run the research model.')}</div>
 <div class="grid equal section-gap">${stat('Retrospective MAE',fmt(m.mae,2),conf.unit,'≈','7 held-out participants')}${stat('Observed coverage',fmt(m.coverage,1),'%','◈','Historical test coverage')}</div>
 <div class="notice warn section-gap">The interval is broad and historical coverage was below the nominal 90% calibration target. It does not establish safety for a new individual.</div><div class="section-gap"><h3>Leading model features</h3><div class="tab-row section-gap">${metrics.importanceSummary[researchVariant].map(x=>'<span class="pill gray">'+e(x)+'</span>').join('')}</div><p class="sub">From the peak-rise importance plots shared during training; importance is not causation.</p></div></section></div>
 <section class="card section-gap">${cardHead('Model benchmark','Retrospective evaluation · 156 meals · 7 held-out participants')}<div class="table-scroll"><table><thead><tr><th>Model</th><th>MAE</th><th>Participant MAE</th><th>R²</th><th>Coverage</th></tr></thead><tbody>${['A','B','C','D'].map(v=>{const x=metrics.models[researchTarget+'_'+v];return `<tr><td><strong>${v} — ${researchNames[v]}</strong></td><td>${fmt(x.mae,2)}</td><td>${fmt(x.participant_mae,2)}</td><td>${fmt(x.r2,4)}</td><td>${fmt(x.coverage,1)}%</td></tr>`}).join('')}</tbody></table></div><p class="sub">R² is a regression score, not classification accuracy. Models were compared during development; no new independent clinical validation was performed.</p></section>
 <div class="grid three section-gap">${stat('Training meals','450','','▦','19 participants')}${stat('Calibration meals','206','','◈','8 participants')}${stat('Test meals','156','','✓','7 participants')}</div>
 <section class="card section-gap">${cardHead('Research provenance')}<p>CGMacros v1.0.0 · <a href="https://physionet.org/content/cgmacros/1.0.0/" target="_blank" rel="noopener">PhysioNet dataset</a> · CC BY-NC-SA 4.0. Pilot study with participant-disjoint splitting and conservative quality filters. The source dataset and models are intended here for noncommercial educational research.</p><p class="sub">Models and preprocessing are your Kaggle exports. Benchmark values are transcribed from the shared notebook output. No raw participant records are shipped.</p></section>`;
}
const lifeMeta={water:['Water','mL','◍'],sleep:['Sleep','h','☾'],activity:['Activity','min','◴'],weight:['Weight','kg','◈']};
function lifestyle(){
 const logs=state.lifestyle.filter(x=>x.date===day).sort((a,b)=>b.time.localeCompare(a.time));
 return `${intro('Lifestyle journal','Record daily habits without automated medical or weight-loss recommendations.')}
 <div class="grid four">${Object.entries(lifeMeta).map(([k,[l,u,i]])=>{const ls=lifestyleFor(k);const v=['water','activity'].includes(k)?ls.reduce((s,x)=>s+x.value,0):ls.at(-1)?.value;return stat(l,fmt(v),u,i,ls.length?ls.length+' log entries':'Not recorded')}).join('')}</div>
 <div class="grid two section-gap"><section class="card">${cardHead('Add a lifestyle entry','Water, activity, sleep or weight') }<form id="lifestyle-form" class="stack"><div class="form-grid">${field('Metric',select('type',Object.entries(lifeMeta).map(([k,v])=>[k,v[0]+' ('+v[1]+')']),'water'))}${field('Value',num('value','','any','Enter amount',true,'0','100000'))}${field('Time','<input type="time" name="time" value="'+timeNow()+'" required>')}${field('Note (optional)',textInput('note','','e.g. walking'))}</div><button class="button primary" type="submit">Save entry</button></form><div class="row section-gap"><span class="muted tiny">Quick water log:</span>${button('+ 250 mL','quick-water','compact','data-value="250"')}${button('+ 500 mL','quick-water','compact','data-value="500"')}</div></section><section class="card">${cardHead('Today’s timeline')}${logs.length?logs.map(x=>`<div class="food-row"><span class="food-icon">${lifeMeta[x.type][2]}</span><span class="food-info"><strong>${lifeMeta[x.type][0]} · ${fmt(x.value)} ${lifeMeta[x.type][1]}</strong><small>${e(x.time)} ${x.note?'· '+e(x.note):''}</small></span>${button('Remove','remove-entry','compact danger',`data-kind="lifestyle" data-id="${e(x.id)}"`)}</div>`).join(''):empty('No lifestyle records for this day.')}</section></div>`;
}
function reportReview(){
 const el=$('#report-review');if(!el)return;
 el.innerHTML=reportDraft.length?`<form id="report-review-form" class="stack"><div class="notice warn">Review every name, value, unit and date against the original report. Nothing is saved automatically.</div><div class="table-scroll"><table class="report-review"><thead><tr><th>Test</th><th>Value</th><th>Unit</th><th>Date</th><th></th></tr></thead><tbody>${reportDraft.map((x,i)=>`<tr><td><input class="test-name" name="name_${i}" value="${e(x.name)}" required></td><td><input type="number" step="any" name="value_${i}" value="${e(x.value)}" required></td><td><input name="unit_${i}" value="${e(x.unit)}" required></td><td><input class="test-date" type="date" name="date_${i}" value="${e(x.date||day)}" required></td><td>${button('Remove','remove-draft','compact','data-index="'+i+'"')}</td></tr>`).join('')}</tbody></table></div><label class="field inline"><input type="checkbox" required class="check">I verified these values against the original report.</label><button class="button primary" type="submit">Save verified results</button></form>`:empty('No extracted values yet. Enter a result manually or extract from a report.');
}
function reports(){
 const sorted=state.reports.slice().sort((a,b)=>b.date.localeCompare(a.date));
 return `${intro('Lab reports','Keep user-verified lab values and report history. No automated diagnosis or interpretation.')}
 <div class="grid two"><section class="card">${cardHead('Manual entry','Copy values from your lab report')}<form id="report-manual-form" class="stack"><div class="form-grid">${field('Test name',textInput('name','','e.g. HbA1c',true))}${field('Result',num('value','','any','',true,'-100000','10000000'))}${field('Unit',textInput('unit','','Printed unit',true))}${field('Report date','<input type="date" name="date" value="'+day+'" required>')}</div><label class="field inline"><input type="checkbox" required class="check">I checked this value and its unit.</label><button type="submit" class="button primary">Save lab result</button></form></section>
 <section class="card">${cardHead('Report extraction','Local text parser or optional Gemini image/PDF extraction')}<form id="report-extract-form" class="stack">${chatStatus?.accessCodeRequired?field('Assistant access code','<input type="password" id="access-code" autocomplete="off" value="'+e(accessCode)+'" placeholder="Set by site owner">'):''}${field('Paste report text (redact personal identifiers)','<textarea name="text" placeholder="HbA1c: 5.8 % (example formatting)"></textarea>')}${field('Optional image or PDF (max 2 MB)','<input type="file" name="report_file" accept="image/png,image/jpeg,image/webp,application/pdf">')}<label class="field inline"><input type="checkbox" name="consent" class="check">Allow sending this redacted text/file to Google Gemini for extraction.</label><div class="row"><button class="button" type="submit" name="mode" value="local">Parse text locally</button><button class="button primary" type="submit" name="mode" value="gemini" ${reportBusy?'disabled':''}>${reportBusy?'Extracting…':'Extract with Gemini'}</button></div><p class="sub">Local parsing reads only a supported set of test labels. Gemini sends the selected document to Google when you explicitly consent. Remove names, IDs and other identifying information first.</p>${reportError?`<div class="notice error">${e(reportError)}</div>`:''}</form></section></div>
 <section class="card section-gap">${cardHead('Review extracted results')}<div id="report-review"></div></section>
 <section class="card section-gap">${cardHead('Verified record history')}${sorted.length?`<div class="table-scroll"><table><thead><tr><th>Date</th><th>Test</th><th>Result</th><th>Unit</th><th></th></tr></thead><tbody>${sorted.map(x=>`<tr><td>${e(x.date)}</td><td><strong>${e(x.name)}</strong></td><td>${fmt(x.value,4)}</td><td>${e(x.unit)}</td><td>${button('Remove','remove-entry','compact danger',`data-kind="reports" data-id="${e(x.id)}"`)}</td></tr>`).join('')}</tbody></table></div>`:empty('No verified results yet.')}</section>`;
}
function parseLabText(text){
 const labels=[['HbA1c',/(?:HbA1c|Hemoglobin A1c)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(%)/i],['Fasting glucose',/(?:Fasting glucose|Fasting blood sugar|FBS)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL|mmol\/L)/i],['Total cholesterol',/(?:Total cholesterol)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL|mmol\/L)/i],['HDL',/(?:HDL(?: cholesterol)?)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL|mmol\/L)/i],['LDL',/(?:LDL(?: cholesterol)?)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL|mmol\/L)/i],['Triglycerides',/Triglycerides\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mg\/dL|mmol\/L)/i],['Hemoglobin',/(?:Hemoglobin|Haemoglobin)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(g\/dL|g\/L)/i],['Vitamin D',/Vitamin\s*D\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(ng\/mL|nmol\/L)/i],['Vitamin B12',/Vitamin\s*B12\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(pg\/mL|pmol\/L)/i],['TSH',/TSH\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(mIU\/L|uIU\/mL|µIU\/mL)/i]];
 return labels.flatMap(([name,pattern])=>{const m=text.match(pattern);return m?[{name,value:Number(m[1]),unit:m[2],date:day}]:[]});
}
function chat(){
 return `${intro('Nutrition assistant','Gemini-powered educational support for food logging and nutrition questions.')}
 <div class="chat-shell"><section class="card">${cardHead('NutriLife AI',chatStatus?.configured?'Gemini key configured on server':'Gemini setup required if not configured',`<span class="pill ${chatStatus?.configured?'':'amber'}">${chatStatus?.configured?'Configured':'Not configured'}</span>`)}
 ${chatStatus?.accessCodeRequired?field('Assistant access code','<input type="password" id="access-code" autocomplete="off" value="'+e(accessCode)+'" placeholder="Set by site owner">'):''}
 <div class="messages" id="messages"><div class="message assistant"><small>NutriLife AI</small>Hello! I can help you understand nutrition labels, track nutrients and learn how the research models were evaluated. I do not provide diagnosis, medication guidance or personalized medical predictions.</div>${chatMessages.map(m=>`<div class="message ${m.role==='user'?'user':'assistant'}"><small>${m.role==='user'?'You':'Gemini'}</small>${e(m.text)}</div>`).join('')}${chatBusy?'<div class="message assistant">Thinking…</div>':''}</div>
 ${chatError?`<div class="notice error">${e(chatError)}</div>`:''}<form id="chat-form" class="chat-compose section-gap"><textarea name="message" placeholder="Ask a nutrition question…" maxlength="3500" aria-label="Message" required></textarea><button class="button primary" type="submit" ${chatBusy?'disabled':''}>Send</button></form><p class="sub">Only the messages you send are transmitted to Gemini. Stored food, glucose, lifestyle and report logs are not automatically attached. Do not share sensitive information.</p></section>
 <aside class="card">${cardHead('Start a conversation')}${['What is the difference between macros and micronutrients?','How can I read a nutrition label?','Why is a glucose research model not a measurement?','How do I track missing nutrient information?'].map(q=>`<button class="quick-question" data-action="quick-question" data-question="${e(q)}">${e(q)}</button>`).join('')}<div class="divider"></div><h3>Privacy & safety</h3><p class="sub">Gemini is an external AI service. Use it for general education, not individual medical advice.</p>${button('Clear conversation','clear-chat','compact')}</aside></div>`;
}
function settings(){
 return `${intro('Workspace settings','Manage your local data and optional API integrations.')}
 <div class="grid equal"><section class="card">${cardHead('Workspace profile','No account required. Logs are saved in this browser.')}<form id="profile-form" class="stack">${field('Workspace name',textInput('name',state.profile.name,'My workspace',true))}<button class="button primary" type="submit">Save profile</button></form><div class="notice section-gap">Browser storage is not encrypted or cloud-synced. Anyone with access to this browser profile may be able to see stored information. Avoid entering sensitive data on shared devices.</div></section>
 <section class="card">${cardHead('API integrations','Keys are configured on Vercel, never in the browser.')}<div class="mini-list"><div><span>Gemini</span><b>${chatStatus?.configured?'Server key configured':'Not configured'}</b></div><div><span>USDA FoodData Central</span><b>Server lookup / demo key</b></div><div><span>CatBoost inference</span><b>Local browser</b></div></div><p class="sub">Set GEMINI_API_KEY in Vercel. Optional GEMINI_MODEL, GEMINI_ACCESS_CODE and USDA_API_KEY are documented in README.</p></section></div><section class="card section-gap">${cardHead('Data controls','Export or reset the local workspace.')}<div class="row">${button('Export JSON','export-data','primary')}${button('Start empty workspace','start-personal','')}${button('Load sample workspace','load-demo','')}${button('Delete local records','delete-data','danger')}</div><p class="sub">Export includes the records on this device. Store it privately. Sample mode contains illustrative logs, not real measurements.</p></section><section class="card section-gap">${cardHead('About NutriLife AI')}<p>NutriLife AI 3.0 by Jagriti Yadav. Nutrition tracking, local journals, and noncommercial glucose-response research powered by your Kaggle-trained CatBoost models.</p><p class="sub">Data sources: legacy NutriLife food catalog (approximate), USDA SR28 reference foods and FoodData Central, and CGMacros v1.0.0 (CC BY-NC-SA 4.0).</p></section>`;
}
let smartText='',smartMode='eaten',smartDraft=null,smartBusy=false,smartError='',smartType='auto',smartTime='',smartAIConsent=state.profile.mealAiConsent===true,researchJob=0,smartEstimate=null,floatOpen=false,floatDraft='',shareHealth=false,smartMicros=false,lookupMissing=null,lookupBusy=false;
const profileConditions=['Type 1 diabetes','Type 2 diabetes','Prediabetes','Gestational diabetes','High blood pressure','High cholesterol','Kidney disease','Other condition'];
const allCatalog=()=>[...foodDb,...state.customFoods];
function profilePanel(){
 const p=state.profile;
 return `<section class="card profile-card"><div class="profile-heading"><span class="profile-bubble">✧</span><div><h2>Let's get to know you</h2><p>Set up once. Your meal analysis will reuse this profile.</p></div></div>
 <form id="smart-profile-form" class="stack"><div class="form-grid three">
 ${field('First name / nickname (optional)',textInput('name',p.name==='My workspace'?'':p.name,'Your name'))}
 ${field('Age (years)',num('age',p.age??'',1,'18 or older',false,'18','100'))}
 ${field('Sex category used by the model',select('gender',[['','Prefer not to say / skip'],['F','Female'],['M','Male']],p.gender||''))}
 ${field('Height (cm)',num('height',p.height??'','any','e.g. 165',false,'100','230'))}
 ${field('Weight (kg)',num('weight',p.weight??'','any','e.g. 65',false,'25','300'))}
 ${field('BMI (calculated)','<output id="profile-bmi" class="bmi-output">'+fmt(mealBmi(p),1)+'</output>')}
 </div>
 <div class="profile-divider"><h3>Health history <small>Optional</small></h3><p class="sub">Choose any conditions you have already been told you have, or leave this blank. Conditions are not features of the current ML model.</p>
 <div class="condition-grid">${profileConditions.map(c=>`<label class="condition-chip"><input type="checkbox" name="condition" value="${e(c)}" ${p.conditions?.includes(c)?'checked':''}><span>${e(c)}</span></label>`).join('')}</div>
 ${field('Other health notes / dietary preferences (optional)','<textarea name="notes" maxlength="240" placeholder="Food preferences or established health conditions; no names or identifiers.">'+e(p.notes||'')+'</textarea>')}
 </div>
 <details class="optional-labs" ${p.hba1c||p.fastingGlucose?'open':''}><summary>Optional: previous lab readings <span>Never required</span></summary><div class="form-grid section-gap">
 ${field('HbA1c (%)',num('hba1c',p.hba1c??'','any','If already tested',false,'2','20'))}
 ${field('Fasting glucose (mg/dL)',num('fastingGlucose',p.fastingGlucose??'','any','If already tested',false,'40','400'))}
 ${field('Date of lab results','<input type="date" name="labDate" value="'+e(p.labDate||'')+'" max="'+today()+'">')}
 </div><label class="field inline"><input type="checkbox" class="check" name="labVerified" ${p.labVerified?'checked':''}>I checked these readings, units and date; use them for the optional research model.</label>
 <p class="sub">A previous reading is never treated as your current pre-meal or post-meal glucose.</p></details>
 <label class="field inline"><input type="checkbox" class="check" name="mealAiConsent" ${p.mealAiConsent?'checked':''}> Use Gemini for meal descriptions by default (sends submitted food text/photo, not the profile).</label>
 <label class="field inline model-consent"><input type="checkbox" class="check" name="researchConsent" ${p.researchConsent?'checked':''}><span>Enable experimental meal-response estimates. I understand they are uncertain, unvalidated and cannot guide treatment, food safety decisions or replace glucose testing.</span></label>
 <div class="row"><button type="submit" class="button primary">Save profile & continue</button>${button('Continue with nutrition only','skip-profile','')}</div>
 <p class="sub">Stored only in this browser, not encrypted. Health information is never sent to Gemini automatically. You can edit or remove it later.</p></form></section>`;
}
function profilePage(){
 return intro('My profile','Your saved details and optional health context.')+profilePanel();
}
function estimateCard(){
 if(!smartDraft)return '';
 if(smartDraft.unmatched.length)return '<div class="notice warn">Glucose research estimate withheld: not all meal items are resolved.</div>';
 if(smartEstimate?.busy)return '<div class="smart-estimate"><span class="pill amber">Experimental</span><h3>Computing research estimate…</h3></div>';
 if(!smartEstimate?.result)return `<div class="smart-estimate"><h3>Glucose response estimate</h3><p>${e(smartEstimate?.reason||'Review the meal to run the experimental model.')}</p>${!profileReady(state.profile)||!state.profile.researchConsent?'<button class="link-button" data-page="profile">Edit profile →</button>':''}</div>`;
 const {result,id}=smartEstimate, m=metrics.models[id],lo=Math.floor(result.lower/5)*5,hi=Math.ceil(result.upper/5)*5;
 return `<div class="smart-estimate"><span class="pill amber">Experimental · not a reading</span><h3>Possible peak rise over 2 hours</h3><div class="estimate-range">${fmt(lo,0)}–${fmt(hi,0)} <small>mg/dL</small></div><p>Broad historical-error band for the entered meal scenario; actual response may be outside it.</p><div class="estimate-meta"><span>${id.endsWith('_C')?'Lab profile model C':'Basic model A · no glucose reading needed'}</span><span>Test MAE ${fmt(m.mae,1)} mg/dL · observed coverage ${fmt(m.coverage,0)}%</span></div><p class="sub">Not clinically validated. Illness, medications, activity and recipe uncertainty are not captured. Never use this number to select a medically safe meal, change treatment or skip testing.</p></div>`;
}
function mealResult(){
 if(!smartDraft)return '';
 const s=calculateMeal(smartDraft.items);
 return `<section class="card section-gap result-card"><div class="card-head"><div><h2>${smartDraft.mode==='planned'?'Your planned meal':'Your meal analysis'}</h2><p>${e(titleCase(smartDraft.type))} · ${e(smartDraft.time)} · ${e(smartDraft.date)} · ${e(smartDraft.timeNote||'')} · ${smartDraft.engine==='gemini'?'AI-assisted food matching':'Local food matching'}</p></div><span class="pill gray">Review portions</span></div>
 ${smartDraft.unmatched.length?`<div class="notice warn">Not matched: ${e(smartDraft.unmatched.join(', '))}. Totals cover recognized items only. Choose a matching USDA reference for any missing foods, or clarify the description.</div>${!smartDraft.saved?`<div class="missing-lookup">${smartDraft.unmatched.map((x,i)=>`<button class="button compact" data-action="lookup-missing" data-index="${i}" ${lookupBusy?'disabled':''}>Find “${e(x.slice(0,90))}”</button>`).join('')}${lookupMissing?`<div class="missing-results">${lookupMissing.foods?.length?lookupMissing.foods.map((f,i)=>`<div><span><strong>${e(f.name)}</strong><small>${e(f.source)} · 100 g reference</small></span><button class="button compact" data-action="use-missing" data-food-index="${i}">Use match</button></div>`).join(''):`<p>${e(lookupMissing.status||'No reference found. Try another description.')}</p>`}</div>`:''}<p class="sub">Find sends only the missing food phrase to USDA. Check the chosen recipe and portion.</p></div>`:''}`:''}
 ${smartDraft.items.length?`<div class="meal-items">${smartDraft.items.map((x,i)=>`<div class="smart-item"><span class="food-icon">${foodIcon(x.food)}</span><div><strong>${e(x.food.name)}</strong><small>${e(x.assumption)} · ${e(x.food.source)}</small></div><label class="portion-edit"><input aria-label="Portion for ${e(x.food.name)}" type="number" min="1" max="2000" step="any" data-smart-grams="${i}" value="${x.grams}" ${smartDraft.saved?'disabled':''}> g</label></div>`).join('')}</div>
 <div class="smart-macros">${[['energy','Energy','kcal'],['protein','Protein','g'],['carbs','Carbs','g'],['fat','Fat','g'],['fiber','Fiber','g']].map(([k,l,u])=>`<div><small>${l}</small><strong>${fmt(s[k].total,k==='energy'?0:1)} <small>${u}</small></strong>${s[k].known<smartDraft.items.length?'<span>Partial</span>':''}</div>`).join('')}</div>
 <details class="smart-micros" ${smartMicros?'open':''}><summary>Vitamins, minerals & other nutrients</summary><div class="smart-microgrid">${NUTRIENTS.filter(([k])=>!['energy','protein','carbs','fat','fiber'].includes(k)).map(([k,l,u])=>`<div><span>${e(l)}</span><b>${fmt(s[k].total,2)} ${s[k].total==null?'':u}</b><small>${s[k].known}/${s[k].count} foods</small></div>`).join('')}</div><p class="sub">Missing values remain unknown, not zero. Mixed recipes and portions are approximate.</p></details>
 <div id="smart-estimate">${estimateCard()}</div>
 <div class="meal-ideas"><h3>Ideas for this meal</h3><ul>${mealIdeas(smartDraft.items).map(x=>'<li>'+e(x)+'</li>').join('')}</ul>${state.profile.conditions?.length?'<p class="sub">Your recorded conditions are not model inputs. Discuss individual dietary changes with your care team; these are general ideas.</p>':''}<button class="button" data-action="ask-about-meal">✧ Ask Gemini about this meal</button><p class="sub">General education: <a href="https://www.cdc.gov/diabetes/healthy-eating/diabetes-meal-planning.html" target="_blank" rel="noopener">CDC meal planning</a>. Not a medical meal prescription.</p></div>
 <div class="row"><button class="button primary" data-action="save-smart-meal" ${smartDraft.saved?'disabled':''}>${smartDraft.saved?'✓ Logged':smartDraft.mode==='planned'?'Log only when eaten':'Confirm & log meal'}</button><button class="button" data-action="clear-smart-meal">Start another meal</button></div>
 <p class="sub">${smartDraft.mode==='planned'?'Plans are not counted in today’s intake until you confirm that you ate them.':'Confirm the estimated quantities once, then the items are added together to your diary.'}</p>`:empty('No reference foods matched. Try naming the ingredients or search the food diary.')}</section>`;
}
function smartOverview(){
 if(!state.profile.completed&&state.mode!=='demo')return `<div class="welcome-header"><span class="eyebrow">YOUR PERSONAL WELLNESS SPACE</span><h2>Eat. Understand. Plan.</h2><p>Describe a meal, then see its nutrition and explore an experimental glucose-response estimate.</p></div>${profilePanel()}`;
 const s=totals(),profile=state.profile, assessments=(state.mealAssessments||[]).filter(x=>x.date===day).slice(-4).reverse();
 return `<div class="welcome-header compact-welcome"><div><span class="eyebrow">YOUR DAILY WELLNESS SPACE</span><h2>${profile.name&&profile.name!=='My workspace'&&state.mode!=='demo'?'Hello, '+e(profile.name)+'.':'What are you eating today?'}</h2><p>Tell us what you ate or plan to eat. We’ll handle the nutrition breakdown.</p></div><button class="button" data-page="profile">${profile.completed?'Edit profile':'Set up profile'}</button></div>
 <section class="meal-composer"><div class="composer-head"><div><h2>One meal, one message.</h2><p>Write naturally, in English, Hindi or Hinglish.</p></div><span class="composer-mark">✧</span></div>
 <div class="meal-mode"><button class="${smartMode==='eaten'?'active':''}" data-action="meal-mode" data-mode="eaten">I already ate</button><button class="${smartMode==='planned'?'active':''}" data-action="meal-mode" data-mode="planned">I plan to eat</button></div>
 <form id="smart-meal-form" class="stack"><textarea id="smart-text" name="meal_text" maxlength="2500" placeholder="${smartMode==='planned'?'I plan to eat two rotis, a bowl of dal and curd…':'Subah 2 parathe aur 1 cup chai pi…'}" aria-label="Describe your meal">${e(smartText)}</textarea>
 <div class="composer-toolbar"><button type="button" class="sample-chip" data-action="meal-example" data-text="2 paratha and 1 cup chai for breakfast">2 parathas + chai</button><button type="button" class="sample-chip" data-action="meal-example" data-text="2 roti and 1 bowl dal and 1 bowl curd">Roti, dal & curd</button><button type="button" class="sample-chip" data-action="meal-example" data-text="1 banana and 1 apple and 200 g yogurt">Fruit & yogurt</button></div>
 <details class="meal-options"><summary>Meal time & optional photo</summary><div class="form-grid section-gap">${field('Meal type',select('meal_type',[['auto','Detect automatically'],...['breakfast','lunch','dinner','snack'].map(t=>[t,titleCase(t)])],smartType))}${field('Meal time','<input type="time" name="meal_time" value="'+e(smartTime)+'">')}${field('Meal photo (optional, ≤2 MB)','<input type="file" name="meal_photo" accept="image/jpeg,image/png,image/webp">',true)}</div><p class="sub">Photos are sent only if you opt in below; avoid faces and identifying details.</p></details>
 <div class="composer-bottom"><label class="field inline"><input type="checkbox" name="ai_consent" class="check" ${smartAIConsent?'checked':''}> Use Gemini to interpret text/photo (sends only this meal)</label><button class="button primary" type="submit" ${smartBusy?'disabled':''}>${smartBusy?'Analyzing…':'Analyze meal →'}</button></div>
 ${chatStatus?.accessCodeRequired?field('Assistant access code','<input type="password" id="access-code" autocomplete="off" value="'+e(accessCode)+'" placeholder="Configured by site owner">'):''}
 <p class="composer-hint">Local reference matching works without Gemini. Estimated portions and food matches are shown for review.</p></form>
 ${smartError?'<div class="notice warn">'+e(smartError)+'</div>':''}</section>
 ${mealResult()}
 <div class="daily-head section-gap"><div><h2>Daily nutrition</h2><p>Automatically updated from meals you confirm</p></div><div class="row"><button class="link-button" data-action="ask-daily">✧ Daily insights</button><button class="link-button" data-page="nutrition">All nutrients →</button></div></div>
 <div class="grid four">${stat('Energy',fmt(s.energy.total,0),'kcal','◉',knownNote(s.energy))}${stat('Protein',fmt(s.protein.total),'g','◈',knownNote(s.protein))}${stat('Carbohydrates',fmt(s.carbs.total),'g','◉',knownNote(s.carbs))}${stat('Fiber',fmt(s.fiber.total),'g','✦',knownNote(s.fiber))}</div>
 <div class="grid two section-gap"><section class="card">${cardHead('Recent food entries','Confirmed foods for this day','<button class="link-button" data-page="food">Open diary →</button>')}${mealsFor().slice(-5).reverse().map(m=>foodRow(m)).join('')||empty('Your confirmed meals will appear here.')}</section><section class="card">${cardHead('Your weekly rhythm','Seven-day logged energy, not a target')}${dayBars()}</section></div>
 ${assessments.length?`<section class="card section-gap">${cardHead('Meal analysis history','Confirmed meals · research ranges remain separate from measured readings')}${assessments.map(a=>`<div class="assessment-row"><div><strong>${e(titleCase(a.type))} · ${e(a.time)}</strong><small>${e(a.foods.map(f=>f.name+' ('+f.grams+' g)').join(', '))}</small></div><span>${a.research?`<b>${fmt(Math.floor(a.research.lower/5)*5,0)}–${fmt(Math.ceil(a.research.upper/5)*5,0)} mg/dL</b><small>Experimental rise only</small>`:a.partial?'Partial meal · no estimate':'Nutrition only'}</span></div>`).join('')}<p class="sub">Historical model outputs are not readings and cannot establish whether a meal is safe.</p></section>`:''}
 <section class="card section-gap optional-tools">${cardHead('Optional records','Use these only if you have information to add.')}<div class="row"><button class="button" data-page="reports">Lab reports</button><button class="button" data-page="glucose">Measured glucose history</button><button class="button" data-page="lifestyle">Lifestyle journal</button><button class="button" data-page="research">Model research</button></div></section>`;
}
function smartContext(){
 const p=state.profile;
 let ctx='This is general nutrition education; not a medical plan and not a glucose measurement. ';
 if(smartDraft?.items.length){
  const s=calculateMeal(smartDraft.items);ctx+=`Meal status: ${smartDraft.mode}; reviewed/estimated foods: ${smartDraft.items.map(x=>x.food.name+' '+x.grams+'g').join('; ')}. Nutrients (approximate, null/missing not zero): ${['energy','protein','carbs','fat','fiber'].map(k=>k+': '+(s[k].total==null?'unknown':Math.round(s[k].total*10)/10)+(s[k].known<s[k].count?' (partial)':'')).join(', ')}. Unmatched: ${smartDraft.unmatched.join(', ')||'none'}. `;
  if(smartEstimate?.result)ctx+= 'A non-validated research model output is available locally, not a basis for dietary or medical decisions. ';
 }
 const t=totals();if(mealsFor().length)ctx+='Confirmed daily food totals: '+['energy','protein','carbs','fat','fiber'].map(k=>k+': '+(t[k].total==null?'unknown':Math.round(t[k].total*10)/10)+(t[k].known<t[k].count?' (partial)':'')).join(', ')+'. ';
 if(shareHealth&&p.conditions?.length)ctx+='User explicitly shared previously diagnosed conditions: '+p.conditions.join(', ')+'. Do not give disease-specific treatment or restrictive dietary advice. ';
 return ctx.slice(0,1600);
}
function renderFloating(){
 const el=$('#floating-assistant');if(!el)return;
 el.innerHTML=`<button class="float-launch" data-action="toggle-float" aria-expanded="${floatOpen}"><span>✧</span><span>${floatOpen?'Close assistant':'Ask NutriLife AI'}</span></button>${floatOpen?`<section class="float-panel" aria-label="NutriLife AI assistant"><header><div><strong>✧ NutriLife AI</strong><small>${smartDraft?.items.length?'Meal context ready':'Nutrition assistant'}</small></div><button type="button" data-action="toggle-float" class="float-close" aria-label="Close assistant">×</button></header><div class="float-context">${smartDraft?.items.length?'Context: '+e(smartDraft.items.map(x=>x.food.name).join(', ')):'Context: confirmed daily food summary, if available.'}</div><div class="float-messages" id="float-messages"><div class="message assistant">Ask about your meal, ingredients, nutrient balance or general preparation ideas.</div>${chatMessages.map(m=>'<div class="message '+(m.role==='user'?'user':'assistant')+'">'+e(m.text)+'</div>').join('')}${chatBusy?'<div class="message assistant">Thinking…</div>':''}</div>${chatError?'<div class="float-error">'+e(chatError)+'</div>':''}
 <form id="float-chat-form"><textarea name="message" maxlength="1600" placeholder="How could I improve this meal?" aria-label="Ask about your meal" required>${e(floatDraft)}</textarea>
 ${chatStatus?.accessCodeRequired?'<input id="access-code" type="password" placeholder="Site assistant access code" value="'+e(accessCode)+'">':''}
 ${state.profile.conditions?.length?`<label class="field inline tiny"><input type="checkbox" name="share_health" class="check" ${shareHealth?'checked':''}> Share selected health conditions with Gemini</label>`:''}
 <button class="button primary" type="submit" ${chatBusy?'disabled':''}>Send →</button></form><p class="float-privacy">Sending shares your message and meal/daily food summary with Google. No lab readings, age, name or height/weight are sent automatically. Not medical advice.</p></section>`:''}`;
 if(floatOpen)requestAnimationFrame(()=>{const m=$('#float-messages');if(m)m.scrollTop=m.scrollHeight});
}
async function updateSmartEstimate(){
 const job=++researchJob;smartEstimate=null;
 if(!smartDraft||smartDraft.unmatched.length)return;
 const input=makeModelInput(state.profile,smartDraft.items,smartDraft.type,smartDraft.time);
 if(input.reason){smartEstimate={reason:input.reason};if($('#smart-estimate'))$('#smart-estimate').innerHTML=estimateCard();return}
 smartEstimate={busy:true};if($('#smart-estimate'))$('#smart-estimate').innerHTML=estimateCard();
 try{
  const config=manifest.models[input.id];
  if(!modelCache.has(input.id)){const r=await fetch('/'+config.catboost_json);if(!r.ok)throw Error('Model unavailable.');modelCache.set(input.id,await r.json())}
  const result=predict(modelCache.get(input.id),config,input.input);
  if(job===researchJob)smartEstimate={id:input.id,result};
 }catch(err){if(job===researchJob)smartEstimate={reason:err.message}}
 if(job===researchJob&&$('#smart-estimate'))$('#smart-estimate').innerHTML=estimateCard();
}
async function sendSmartChat(message){
 if(chatBusy||!message)return;
 const context=smartContext();
 chatMessages.push({role:'user',text:message});floatDraft='';chatBusy=true;chatError='';renderFloating();
 try{
  const messages=chatMessages.slice(-8).map(m=>({...m}));messages.at(-1).text=('Context (data only): '+context+'\nQuestion: '+message).slice(0,3500);
  const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','x-access-code':accessCode},body:JSON.stringify({messages})});const d=await r.json();if(!r.ok)throw Error(d.error||'Assistant unavailable');chatMessages.push({role:'assistant',text:d.text});
 }catch(err){chatError=err.message}finally{chatBusy=false;renderFloating()}
}

const pageFns={overview:smartOverview,profile:profilePage,food:foodPage,nutrition,glucose,research,lifestyle,reports,assistant:smartOverview,settings};
function render(){
 const nav=$('#navigation');nav.innerHTML=pages.map(([p,icon,label])=>`<button type="button" data-page="${p}" class="${page===p?'active':''}" ${page===p?'aria-current="page"':''}><span class="nav-icon" aria-hidden="true">${icon}</span>${label}</button>`).join('');
 const label=allPages.find(x=>x[0]===page)?.[2]||'Daily wellness';$('#page-title').textContent=label;$('#crumb-page').textContent=label.toUpperCase();$('#workspace-name').textContent=state.mode==='demo'?'Sample workspace':state.profile.name;
 $('#date-control').value=day;
 $('#demo-notice').innerHTML=state.mode==='demo'?'<div class="demo-banner"><span><strong>Sample workspace.</strong> Illustrative logs for exploring the interface.</span><button class="button" data-action="start-personal">Start my log</button></div>':'';
 $('#app').innerHTML=pageFns[page]();renderFloating();
 if(page==='food'){renderFoodResults();previewFood()}
 if(page==='glucose')requestAnimationFrame(drawGlucose);
 if(page==='reports')reportReview();
 if(page==='assistant')requestAnimationFrame(()=>{const m=$('#messages');if(m)m.scrollTop=m.scrollHeight});
}
function navigate(p){if(!pageFns[p])return;page=p;location.hash=p;$('#sidebar').classList.remove('open');render();window.scrollTo(0,0)}
function fileToBase64(file){return new Promise((resolve,reject)=>{let reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file)})}
async function apiStatus(){try{const r=await fetch('/api/chat',{cache:'no-store'});chatStatus=await r.json()}catch{chatStatus={configured:false}}if(['settings','reports'].includes(page))render();else renderFloating()}
function saveAndRender(message){save();render();toast(message)}
document.addEventListener('click',async ev=>{
 const btn=ev.target.closest('[data-page],[data-action]');
 if(!btn)return;
 if(btn.dataset.page){navigate(btn.dataset.page);return}
 const a=btn.dataset.action;
 if(a==='toggle-float'){floatOpen=!floatOpen;renderFloating();return}
 if(a==='skip-profile'){state.profile={...state.profile,completed:true,researchConsent:false};save();navigate('overview');return}
 if(a==='meal-mode'){smartMode=btn.dataset.mode;render();return}
 if(a==='meal-example'){smartText=btn.dataset.text;render();$('#smart-text')?.focus();return}
 if(a==='clear-smart-meal'){researchJob++;smartDraft=null;smartEstimate=null;smartText='';smartError='';lookupMissing=null;lookupBusy=false;render();return}
 if(a==='lookup-missing'){
  if(lookupBusy||!smartDraft||smartDraft.saved)return;
  const draft=smartDraft,index=Number(btn.dataset.index),phrase=draft.unmatched[index];if(!phrase)return;
  const query=phrase.replace(/^[0-9.]+\s*(?:g|grams?|kg|ml|cups?|bowls?|pieces?)?\s*/i,'').replace(/^(?:i ate|i had|i plan to eat)\s+/i,'').slice(0,100).trim();
  if(!query)return;
  lookupBusy=true;lookupMissing={index,foods:[],status:'Searching reference foods…'};render();
  try{const r=await fetch('/api/foods?q='+encodeURIComponent(query)),d=await r.json();if(!r.ok)throw Error(d.error||'Reference search unavailable');if(draft===smartDraft)lookupMissing={index,foods:(d.foods||[]).slice(0,5),status:'No matching reference found.'}}catch(err){if(draft===smartDraft)lookupMissing={index,foods:[],status:err.message}}
  lookupBusy=false;if(draft===smartDraft)render();return;
 }
 if(a==='use-missing'){
  if(!smartDraft||smartDraft.saved||!lookupMissing)return;
  const draft=smartDraft,i=lookupMissing.index,food=lookupMissing.foods?.[Number(btn.dataset.foodIndex)];if(!food)return;
  const phrase=draft.unmatched[i],reported=phrase.match(/(\d+(?:\.\d+)?)\s*(g|grams?|kg)\b/i);
  const grams=reported?Math.min(2000,Number(reported[1])*(reported[2].toLowerCase()==='kg'?1000:1)):100;
  if(!(grams>0))return;
  draft.items.push({food,grams,assumption:reported?'Reported weight; selected reference':'Assumed 100 g; review portion'});draft.unmatched.splice(i,1);lookupMissing=null;render();await updateSmartEstimate();return;
 }
 if(a==='ask-daily'){floatOpen=true;floatDraft='Summarize my confirmed food intake today and suggest general balanced meal ideas.';renderFloating();$('#float-chat-form textarea')?.focus();return}
 if(a==='ask-about-meal'){floatOpen=true;floatDraft='What are some practical ways to make this meal more balanced?';renderFloating();$('#float-chat-form textarea')?.focus();return}
 if(a==='save-smart-meal'){
  if(!smartDraft||smartDraft.saved||!smartDraft.items.length)return;
  if(smartDraft.mode==='planned'&&!confirm('Confirm that you actually ate this meal now.'))return;
  if(smartDraft.unmatched.length&&!confirm('Only recognized items will be saved. The meal totals will be incomplete. Continue?'))return;
  const meal=smartDraft,assessmentId=uid();
  state.meals.push(...meal.items.map(({food,grams})=>({id:uid(),assessmentId,date:meal.date,time:meal.time,type:meal.type,food,grams,nutrients:scaleNutrients(food.nutrients,grams)})));
  (state.mealAssessments ||= []).push({id:assessmentId,date:meal.date,time:meal.time,type:meal.type,foods:meal.items.map(x=>({name:x.food.name,grams:x.grams})),research:!meal.unmatched.length&&smartEstimate?.result?{id:smartEstimate.id,lower:smartEstimate.result.lower,upper:smartEstimate.result.upper}:null,partial:meal.unmatched.length>0});
  meal.saved=true;saveAndRender('Meal logged. Daily nutrients updated.');return;
 }

 if(a==='start-personal'||a==='load-demo'||a==='delete-data'){
  if(!window.confirm(a==='load-demo'?'Replace the current workspace with illustrative sample logs? Export your existing data first.':'Clear current workspace records on this browser? Export them first if needed.'))return;
  state=a==='load-demo'?makeDemo():blankState();selectedFood=null;day=today();smartDraft=null;smartEstimate=null;smartText='';chatMessages=[];shareHealth=false;researchJob++;saveAndRender(a==='load-demo'?'Sample workspace loaded':'Empty personal workspace started');return;
 }
 if(a==='remove-entry'){
  const kind=btn.dataset.kind;if(!['meals','glucose','lifestyle','reports'].includes(kind))return;
  const removed=state[kind].find(x=>x.id===btn.dataset.id);state[kind]=state[kind].filter(x=>x.id!==btn.dataset.id);if(kind==='meals'&&removed?.assessmentId)state.mealAssessments=(state.mealAssessments||[]).filter(x=>x.id!==removed.assessmentId);saveAndRender('Entry removed');return;
 }
 if(a==='food-mode'){foodMode=btn.dataset.mode;selectedFood=null;render();return}
 if(a==='select-food'){
  selectedFood=currentFoods().find(f=>f.id===btn.dataset.id);renderFoodResults();previewFood();
  if(selectedFood?.fdcId){const selectedId=selectedFood.id;try{const res=await fetch('/api/foods?id='+encodeURIComponent(selectedFood.fdcId));const d=await res.json();if(res.ok&&d.food&&selectedFood?.id===selectedId){selectedFood=d.food;previewFood()}}catch{}}
  return;
 }
 if(a==='nutrient-tab'){nutrientTab=btn.dataset.tab;render();return}
 if(a==='reset-research'){researchValues={};researchResult=null;render();return}
 if(a==='quick-water'){state.lifestyle.push({id:uid(),date:day,time:timeNow(),type:'water',value:Number(btn.dataset.value),note:''});saveAndRender('Water logged');return}
 if(a==='remove-draft'){const form=$('#report-review-form');if(form){const fd=new FormData(form);reportDraft=reportDraft.map((x,i)=>({name:fd.get('name_'+i)||x.name,value:Number(fd.get('value_'+i)),unit:fd.get('unit_'+i)||'',date:fd.get('date_'+i)||day}));}reportDraft.splice(Number(btn.dataset.index),1);reportReview();return}
 if(a==='quick-question'){const field=$('#chat-form textarea');if(field){field.value=btn.dataset.question;field.focus()}return}
 if(a==='clear-chat'){chatMessages=[];chatError='';render();return}
 if(a==='export-data'){
  const b=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}),url=URL.createObjectURL(b),link=document.createElement('a');link.href=url;link.download='NutriLife_workspace_'+today()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Local workspace exported');return;
 }
});
document.addEventListener('input',ev=>{
 if(ev.target.id==='smart-text')smartText=ev.target.value;
 if(ev.target.closest('#float-chat-form')&&ev.target.name==='message')floatDraft=ev.target.value;
 if(ev.target.closest('#smart-profile-form')&&['height','weight'].includes(ev.target.name)){const fd=new FormData(ev.target.form);$('#profile-bmi').textContent=fmt(mealBmi({height:Number(fd.get('height')),weight:Number(fd.get('weight'))}),1)}
 if(ev.target.id==='food-query'){query=ev.target.value;if(foodMode==='local')renderFoodResults()}
 if(ev.target.closest('#meal-form')&&ev.target.name==='grams')updatePortion();
 if(ev.target.id==='access-code')accessCode=ev.target.value;
});
document.addEventListener('change',ev=>{
 if(ev.target.closest('#smart-meal-form')){
  if(ev.target.name==='ai_consent'){smartAIConsent=ev.target.checked;state.profile.mealAiConsent=smartAIConsent;save()}
  if(ev.target.name==='meal_type')smartType=ev.target.value;
  if(ev.target.name==='meal_time')smartTime=ev.target.value;
 }
 if(ev.target.name==='share_health')shareHealth=ev.target.checked;
 if(ev.target.dataset.smartGrams!==undefined&&smartDraft&&!smartDraft.saved){
  const g=Number(ev.target.value),i=Number(ev.target.dataset.smartGrams);
  if(!Number.isFinite(g)||g<1||g>2000){toast('Enter a portion from 1 to 2000 g.');render();return}
  smartDraft.items[i].grams=g;smartDraft.items[i].assumption='Portion adjusted by you';render();updateSmartEstimate();return;
 }
 if(ev.target.id==='date-control'){day=ev.target.value||today();render()}
 if(ev.target.name==='food-category'){category=ev.target.value;renderFoodResults()}
 if(ev.target.name==='food-sort'){foodSort=ev.target.value;renderFoodResults()}
 if(ev.target.name==='food-diet'){dietFilter=ev.target.value;renderFoodResults()}
 if(ev.target.name==='research-target'||ev.target.name==='research-variant'){
  const form=$('#research-form');if(form){const fd=new FormData(form);for(const [k,v] of fd){if(k==='research_consent')continue;researchValues[k]=['gender','meal_type'].includes(k)?v:Number(v)}}
  if(ev.target.name==='research-target')researchTarget=ev.target.value;else researchVariant=ev.target.value;
  researchResult=null;render();
 }
});
document.addEventListener('submit',async ev=>{
 const form=ev.target;if(!form.id)return;ev.preventDefault();
 const fd=new FormData(form),str=k=>String(fd.get(k)||'').trim(),val=k=>Number(fd.get(k));
 try{
  switch(form.id){
   case 'smart-profile-form':{
    const n=k=>str(k)===''?null:Number(str(k));
    state.profile={name:str('name').slice(0,44)||'My workspace',age:n('age'),gender:str('gender'),height:n('height'),weight:n('weight'),conditions:fd.getAll('condition').filter(x=>profileConditions.includes(x)),notes:str('notes').slice(0,240),hba1c:n('hba1c'),fastingGlucose:n('fastingGlucose'),labDate:str('labDate'),labVerified:fd.get('labVerified')==='on'&&!!str('labDate'),researchConsent:fd.get('researchConsent')==='on',mealAiConsent:fd.get('mealAiConsent')==='on',completed:true};
    if(state.mode==='demo'){state=({...blankState(),profile:state.profile});smartDraft=null;smartEstimate=null}
    smartAIConsent=state.profile.mealAiConsent;save();navigate('overview');updateSmartEstimate();toast('Profile saved once, ready for meal analysis');return;
   }
   case 'smart-meal-form':{
    if(smartBusy)return;
    smartText=str('meal_text');smartType=str('meal_type')||'auto';smartTime=str('meal_time');smartAIConsent=fd.get('ai_consent')==='on';
    const file=fd.get('meal_photo'),hasPhoto=Boolean(file?.size);
    if(!smartText&&!hasPhoto)throw Error('Describe your meal or attach a photo.');
    if(hasPhoto&&!smartAIConsent)throw Error('Allow Gemini to process the selected meal photo, or describe the food in text.');
    if(hasPhoto&&(file.size>2*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)))throw Error('Choose PNG, JPG or WebP up to 2 MB.');
    const submitted={mode:smartMode,date:day},desc=smartText;
    smartBusy=true;smartError='';smartDraft=null;smartEstimate=null;lookupMissing=null;lookupBusy=false;researchJob++;render();
    let parsed=null,engine='local',inferred='';
    try{
     if(smartAIConsent){
      const attachment=hasPhoto?{mimeType:file.type,data:await fileToBase64(file)}:undefined;
      const catalog=foodDb.map(({id,name,serving,servingLabel})=>({id,name,serving,servingLabel}));
      const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','x-access-code':accessCode},body:JSON.stringify({mode:'meal',consent:true,text:desc,attachment,catalog})});
      const d=await r.json();if(!r.ok)throw Error(d.error||'Gemini meal parsing unavailable');
      parsed=normalizeParsedMeal(d,allCatalog());engine='gemini';inferred=d.mealType;
     }
    }catch(err){smartError=err.message+(desc?' Local text matching used instead.':' Describe the foods to use local matching.');}
    if(!parsed&&desc)parsed=parseLocalMeal(desc,allCatalog());
    if(parsed){if(hasPhoto&&engine!=='gemini')parsed.unmatched.push('Photo not analyzed');const type=smartType==='auto'?(inferred||mealType(desc,smartTime||timeNow())):smartType;const inferredTime=inferMealTime(desc,type,smartTime,timeNow());smartDraft={...submitted,...parsed,engine,type,time:inferredTime.time,timeNote:inferredTime.note,saved:false}}
    smartBusy=false;render();await updateSmartEstimate();return;
   }
   case 'float-chat-form':{
    const msg=str('message');shareHealth=fd.get('share_health')==='on';await sendSmartChat(msg);return;
   }
   case 'food-search-form':{
    query=$('#food-query').value.trim();if(foodMode==='local'){renderFoodResults();return}
    if(!query){usdaStatus='Enter a food name.';renderFoodResults();return}
    usdaFoods=[];usdaStatus='Searching USDA…';renderFoodResults();
    const r=await fetch('/api/foods?q='+encodeURIComponent(query)),d=await r.json();
    if(!r.ok){usdaStatus=d.error||'Search unavailable';renderFoodResults();return}
    usdaFoods=d.foods||[];usdaStatus=usdaFoods.length+' USDA results · per 100 g';renderFoodResults();return;
   }
   case 'meal-form':{
    if(!selectedFood)throw Error('Select a food first.');
    const grams=val('grams'),ns=scaleNutrients(selectedFood.nutrients,grams);
    state.meals.push({id:uid(),date:day,time:str('time'),type:str('meal_type'),food:selectedFood,grams,nutrients:ns});
    saveAndRender('Food added to diary');return;
   }
   case 'custom-food-form':{
    const ns={};for(const [k] of NUTRIENTS){if(str(k)!==''){const n=val(k);if(!Number.isFinite(n)||n<0)throw Error('Use nonnegative numeric nutrient values.');ns[k]=n}}
    if(!Object.keys(ns).length)throw Error('Enter at least one nutrient value from the label.');
    const item={id:'custom-'+uid(),name:str('name').slice(0,100),category:'Custom',serving:100,source:'User-entered nutrition label (unverified)',diet:'Not verified',allergens:[],nutrients:ns};
    state.customFoods.push(item);selectedFood=item;query='';category='';foodSort='';dietFilter='';foodMode='local';saveAndRender('Custom food saved');return;
   }
   case 'glucose-form':{
    if(!(val('value')>0))throw Error('Enter a measured positive value.');
    state.glucose.push({id:uid(),date:day,time:str('time'),value:val('value'),context:str('context'),note:str('note').slice(0,300)});
    saveAndRender('Reading logged');return;
   }
   case 'lifestyle-form':{
    const type=str('type'),value=val('value');if(!lifeMeta[type]||!Number.isFinite(value)||value<0)throw Error('Enter a valid value.');
    const max={water:100000,sleep:24,activity:1440,weight:1000}[type];
    if(value>max||type==='weight'&&value===0)throw Error('Check the unit and value.');
    state.lifestyle.push({id:uid(),date:day,time:str('time'),type,value,note:str('note').slice(0,300)});saveAndRender('Lifestyle entry saved');return;
   }
   case 'research-form':{
    if(researchBusy)return;
    const id=researchTarget+'_'+researchVariant,config=manifest.models[id];
    const input=Object.fromEntries(config.features.map(k=>[k,['gender','meal_type'].includes(k)?str(k):val(k)]));
    researchValues={...researchValues,...input};researchResult=null;researchBusy=true;render();
    try{
     if(!modelCache.has(id)){const response=await fetch('/'+config.catboost_json);if(!response.ok)throw Error('Model artifact unavailable.');modelCache.set(id,await response.json())}
     const result=predict(modelCache.get(id),config,input);researchResult={id,...result};toast('Research simulation completed');
    }catch(err){toast(err.message)}finally{researchBusy=false;if(page==='research')render()}
    return;
   }
   case 'report-manual-form':{
    state.reports.push({id:uid(),name:str('name').slice(0,80),value:val('value'),unit:str('unit').slice(0,30),date:str('date')});saveAndRender('Verified lab result saved');return;
   }
   case 'report-extract-form':{
    const mode=ev.submitter?.value||'local',text=str('text');reportError='';
    if(mode==='local'){
      reportDraft=parseLabText(text);
      if(!reportDraft.length){reportError='No supported test and unit pairs found. Enter values manually or use optional Gemini extraction.';render();return}
      render();return;
    }
    if(fd.get('consent')!=='on'){reportError='Check the consent box before sending data to Gemini.';render();return}
    const file=fd.get('report_file');if(file?.size>2*1024*1024){reportError='Maximum file size is 2 MB.';render();return}
    if(!text&&!file?.size){reportError='Provide report text or an image/PDF.';render();return}
    let attachment;if(file?.size)attachment={mimeType:file.type,data:await fileToBase64(file)};
    reportBusy=true;render();
    try{const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','x-access-code':accessCode},body:JSON.stringify({mode:'report',text,attachment,consent:true})});const d=await r.json();if(!r.ok)throw Error(d.error||'Extraction failed');reportDraft=d.items||[];if(!reportDraft.length)reportError='No numeric results were returned. Enter manually.'}catch(err){reportError=err.message}finally{reportBusy=false;if(page==='reports')render()}return;
   }
   case 'report-review-form':{
    const records=reportDraft.map((_,i)=>({id:uid(),name:str('name_'+i).slice(0,80),value:val('value_'+i),unit:str('unit_'+i).slice(0,30),date:str('date_'+i)}));
    if(records.some(x=>!x.name||!x.unit||!x.date||!Number.isFinite(x.value)))throw Error('Complete all verified fields.');
    state.reports.push(...records);reportDraft=[];saveAndRender('Verified report results saved');return;
   }
   case 'profile-form':state.profile.name=str('name').slice(0,44)||'My workspace';saveAndRender('Workspace profile saved');return;
   case 'chat-form':{
    if(chatBusy)return;const message=str('message');if(!message)return;
    chatMessages.push({role:'user',text:message});chatBusy=true;chatError='';render();
    try{const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json','x-access-code':accessCode},body:JSON.stringify({messages:chatMessages.slice(-10)})});const data=await r.json();if(!r.ok)throw Error(data.error||'Assistant unavailable');chatMessages.push({role:'assistant',text:data.text})}catch(err){chatError=err.message}finally{chatBusy=false;if(page==='assistant')render()}return;
   }
  }
 }catch(err){toast(err.message||'Could not complete action');}
});
$('#menu-toggle').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);if(pageFns[p]&&p!==page){page=p;render()}});
window.addEventListener('resize',()=>{if(page==='glucose')drawGlucose()});
if(pageFns[location.hash.slice(1)])page=location.hash.slice(1);if(page==='assistant'){page='overview';floatOpen=true}
render();apiStatus();
