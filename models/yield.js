const {read,mean,fit,neighbors,quantile,reportSplit,mae} = require('./models');
const history = read('01_district_yield');
const key = (state,district,crop,year) => JSON.stringify([state,district,crop,year]);
const index = new Map(history.map(r => [key(r.state,r.district,r.crop,r.year),r]));
function features(state,district,crop,year) {
  const prev = [1,2,3].map(lag => index.get(key(state,district,crop,year-lag)));
  if (prev.some(r => !r || r.yield_kg_per_ha<=0) || prev[0].area_ha<1000) return null;
  return {state,district,crop,year,priorMean:mean(prev.map(r=>r.yield_kg_per_ha)),
    priorYield:prev[0].yield_kg_per_ha, logArea:Math.log(prev[0].area_ha),
    rain:mean(prev.map(r=>r.season_rain_mm)), temp:mean(prev.map(r=>r.season_tmax_c))};
}
function forecast(model,row) {
  const ratios = neighbors(model,row);
  return [0.2,0.5,0.8].map(q => quantile(ratios,q)*row.priorMean);
}
function trainYield() {
  const rows = [];
  for (const r of history) {
    const x = features(r.state,r.district,r.crop,r.year);
    if (x && r.yield_kg_per_ha>0) rows.push({...x,actual:r.yield_kg_per_ha,ratio:r.yield_kg_per_ha/x.priorMean});
  }
  const train = rows.filter(r=>r.year<=2016), test = rows.filter(r=>r.year===2017);
  reportSplit(train,test);
  const model = fit(train,['priorMean','priorYield','logArea','rain','temp'],['state','district','crop'],'ratio',25);
  const pred = test.map(r=>forecast(model,r)), truth = test.map(r=>r.actual);
  console.log('Median forecast MAE (kg/ha):',mae(truth,pred.map(p=>p[1])).toFixed(1));
  console.log('Three-year mean MAE (kg/ha):',mae(truth,test.map(r=>r.priorMean)).toFixed(1));
  console.log('P20–P80 empirical coverage (target 60%):',
    (100*mean(truth.map((v,i)=>Number(v>=pred[i][0] && v<=pred[i][2])))).toFixed(1)+'%');
  return model;
}
module.exports = {history,features,forecast,trainYield};