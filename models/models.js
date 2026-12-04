const fs = require('fs');
const read = name => JSON.parse(fs.readFileSync(name + '.json', 'utf8'));
const mean = xs => xs.reduce((s,x) => s+x,0) / xs.length;
function fit(rows, numeric, categories, target, k) {
  if (!rows.length) throw Error('Empty training set');
  const scales = numeric.map(key => {
    const avg = mean(rows.map(r => r[key]));
    return Math.sqrt(mean(rows.map(r => (r[key]-avg)**2))) || 1;
  });
  return {numeric, categories, target, k, scales, rows: rows.map(r =>
    Object.fromEntries([...numeric,...categories,target].map(key => [key,r[key]])))};
}
function neighbors(model,row) {
  const {numeric,categories,scales,rows,k,target} = model;
  if (!numeric.every(key => Number.isFinite(row[key])) ||
      !categories.every(key => typeof row[key] === 'string')) throw Error('Incomplete model input');
  const distances = rows.map(r => {
    let distance = categories.reduce((d,key) => d + (r[key] === row[key] ? 0 : 4),0);
    numeric.forEach((key,i) => { distance += ((r[key]-row[key])/scales[i])**2; });
    return [distance,r[target]];
  });
  return distances.sort((a,b) => a[0]-b[0]).slice(0,k).map(pair => pair[1]);
}
function quantile(values,q) {
  const sorted = [...values].sort((a,b) => a-b);
  const pos = (sorted.length-1)*q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo]+(pos-lo)*(sorted[hi]-sorted[lo]);
}
function vote(values) {
  const counts = new Map();
  for (const x of values) counts.set(x,(counts.get(x)||0)+1);
  return [...counts.keys()].sort((a,b) => counts.get(b)-counts.get(a) || a.localeCompare(b))[0];
}
function reportSplit(train,test) {
  console.log('Train:',train.length,'Test:',test.length,'Train share:',
    (100*train.length/(train.length+test.length)).toFixed(1)+'%');
}
const mae = (truth,pred) => mean(truth.map((x,i) => Math.abs(x-pred[i])));
module.exports = {read,mean,fit,neighbors,quantile,vote,reportSplit,mae};