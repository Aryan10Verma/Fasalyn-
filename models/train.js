const fs = require('fs');
const {read} = require('./models');
const {trainYield} = require('./yield');
const {trainSatellite} = require('./satellite');
const {trainCrop} = require('./crop');
for (const [name,train] of [['yield',trainYield],['cropland',trainSatellite],['dominant_crop',trainCrop]]) {
  console.log('Training',name);
  fs.writeFileSync(name+'_model.json',JSON.stringify(train()));
}
const ndvi = read('04_district_satellite_ndvi_2020');
console.table(ndvi.filter(r=>r.district==='Bathinda').map(r=>({quarter:r.quarter_2020,meanNDVI:r.ndvi_mean})));