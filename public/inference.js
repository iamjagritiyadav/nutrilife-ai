// CatBoost symmetric numeric trees, exported from the user's fitted sklearn pipeline.
// All numerical model inputs are already transformed in the original Python pipeline.
export function preprocess(input, config){
  const p=config.preprocessing;
  const vector=p.numeric_features.map((f,i)=>{
    const raw=input[f];
    if(raw===undefined||raw===null||raw===''||!Number.isFinite(Number(raw))) throw Error('Enter '+f+' for this model.');
    const value=Number(raw);
    if(!Number.isFinite(p.scaler_scale[i])||p.scaler_scale[i]===0)throw Error('Invalid model scale');
    return Math.fround((value-p.scaler_mean[i])/p.scaler_scale[i]);
  });
  p.categorical_features.forEach((f,i)=>{
    if(!p.categories[i].includes(input[f])) throw Error('Unsupported '+f+' for this research model.');
    p.categories[i].forEach(c=>vector.push(input[f]===c?1:0));
  });
  return vector;
}
export function predictRaw(treeModel, vector){
  let sum=0;
  const features=treeModel.features_info.float_features;
  const featureMap=new Map(features.map(f=>[f.feature_index,f.flat_feature_index]));
  for(const tree of treeModel.oblivious_trees){
    let leaf=0;
    (tree.splits||[]).forEach((s,i)=>{
      if(s.split_type!=='FloatFeature') throw Error('Unsupported split type');
      const index=featureMap.get(s.float_feature_index);
      if(index===undefined||!Number.isFinite(vector[index]))throw Error('Invalid inference feature');
      if(vector[index]>Math.fround(s.border)) leaf+=2**i;
    });
    if(!Number.isFinite(tree.leaf_values[leaf]))throw Error('Invalid tree leaf');
    sum+=tree.leaf_values[leaf];
  }
  let [scale,bias]=treeModel.scale_and_bias;
  return sum*scale+bias[0];
}
export function predict(model, config, input){
  const estimate=Math.max(0,predictRaw(model,preprocess(input,config)));
  return {estimate,lower:Math.max(0,estimate-config.error_margin),upper:estimate+config.error_margin};
}
