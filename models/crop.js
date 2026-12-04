const {read,mean,fit,neighbors,vote,reportSplit} = require('./models');
function trainCrop() {
  const rows = read('03_weather_crop_recommendation');
  const key = (r,year) => JSON.stringify([r.state,r.district,year]);
  const index = new Map(rows.map(r=>[key(r,r.year),r]));
  const weather = Object.keys(rows[0]).filter(k=>k.startsWith('kharif_') || k.startsWith('rabi_'));
  const data = [];
  for (const r of rows) {
    const prior = [1,2,3].map(lag=>index.get(key(r,r.year-lag)));
    if (prior.some(x=>!x)) continue;
    const x = {year:r.year,state:r.state,district:r.district,previous:prior[0].dominant_crop,dominant_crop:r.dominant_crop};
    for (const k of weather) x[k] = mean(prior.map(p=>p[k]));
    data.push(x);
  }
  const train = data.filter(r=>r.year<=2016), test = data.filter(r=>r.year===2017);
  reportSplit(train,test);
  const model = fit(train,weather,['state','district','previous'],'dominant_crop',5);
  const accuracy = predictions => 100*mean(test.map((r,i)=>Number(r.dominant_crop===predictions[i])));
  console.log('Dominant-crop accuracy:',accuracy(test.map(r=>vote(neighbors(model,r)))).toFixed(1)+'%');
  console.log('Repeat-last-crop accuracy:',accuracy(test.map(r=>r.previous)).toFixed(1)+'%');
  return model;
}
module.exports = {trainCrop};