const {read,mean,fit,neighbors,reportSplit,mae} = require('./models');
function trainSatellite() {
  const rows = read('02_satellite_field_chips'), held = new Set(['Bathinda','Latur']);
  const train = rows.filter(r=>!held.has(r.district)), test = rows.filter(r=>held.has(r.district));
  reportSplit(train,test);
  const cols = ['ndvi_mean','ndvi_std','ndwi_mean','ndmi_mean','nir_reflectance','swir1_reflectance'];
  const model = fit(train,cols,['season'],'cropland_fraction',25);
  const truth = test.map(r=>r.cropland_fraction);
  const preds = test.map(r=>mean(neighbors(model,r)));
  console.log('Cropland MAE (percentage points):',(100*mae(truth,preds)).toFixed(2));
  const baseline = mean(train.map(r=>r.cropland_fraction));
  console.log('Training-mean baseline MAE (points):',(100*mae(truth,test.map(()=>baseline))).toFixed(2));
  return model;
}
module.exports = {trainSatellite};