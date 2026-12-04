const {read} = require('./models');
const {history,features,forecast} = require('./yield');
const model = read('yield_model');
function rankRabi(state,district,year,prices,weight) {
  if (!(weight>=0 && weight<=1)) throw Error('Risk weight must be between 0 and 1');
  const ranking = [];
  for (const [crop,price] of Object.entries(prices)) {
    if (!Number.isFinite(price) || price<=0) throw Error('Expected a positive price per quintal');
    const supported = history.some(r=>r.state===state && r.district===district && r.crop===crop &&
      r.season==='Rabi' && r.year>=year-5 && r.year<year && r.area_ha>=1000);
    const x = features(state,district,crop,year);
    if (!supported || !x) continue;
    const [p20,p50,p80] = forecast(model,x);
    ranking.push({crop,P20_kg_ha:Math.round(p20),P50_kg_ha:Math.round(p50),P80_kg_ha:Math.round(p80),
      score_Rs_ha:Math.round(price/100*(weight*p50+(1-weight)*p20))});
  }
  return ranking.sort((a,b)=>b.score_Rs_ha-a.score_Rs_ha);
}
const examplePrices = {Wheat:2000,Barley:1800,Chickpea:4500,'Rapeseed & Mustard':4000};
console.table(rankRabi('Punjab','Bathinda',2017,examplePrices,0.5));