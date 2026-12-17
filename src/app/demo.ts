import { createEntry, currencyFor, dateOnly, type Entry } from './model';

export function demoEntries(): Entry[] {
  const examples = [
    ['Wireless Over-Ear Headphones','AUS',59.99,28.50,350,'Approved','headphones'],
    ['Adjustable Laptop Stand','UK',34.99,18.20,320,'Approved','stand'],
    ['Stainless Steel Water Bottle','USA',24.99,11.50,280,'Approved','bottle'],
    ['Kitchen Drawer Organizer','AUS',19.99,12.80,190,'Researching','organizer'],
    ['Resistance Bands Set','UK',17.99,10.20,180,'Approved','bands'],
  ] as const;
  const items = examples.map(([name, market, price, cost, sales, status, image], index) => {
    const entry = createEntry('products', {name, market, price, cost, sales, status, currency:currencyFor[market], compliance:'Passed',
      image:'/demo/'+image+'.webp', activeListings:49 + index*7, supplierRating:78 + index*4, delivery:4 + index, priceStability:80,
      fixedFee:index < 3 ? [9,5,3.75][index] : 0, platform:'eBay'});
    entry.created = new Date(Date.now() - (index + 1) * 86_400_000 * 0.32).toISOString();
    entry.updated = entry.created;
    return entry;
  });
  const categories = ['Compact USB Hub','Stainless Travel Mug','Desk Mat','Packing Cubes','Cable Organizer','Laptop Sleeve','Yoga Towel','Packing Tape'];
  const marketCounts = ['UK','USA','AUS','Spain'].flatMap((market,i) => Array<string>([43,37,48,15][i]).fill(market));
  const distribution = [18,28,40,57];
  let productIndex = 0;
  distribution.forEach((count, week) => {
    for (let index=0;index<count;index++) {
      const market = marketCounts[(productIndex * 41) % marketCounts.length];
      const status = index < [3,4,6,7][week] ? 'Approved' : ['Researching','Rejected','Rejected','On hold','Researching','Rejected','Researching','Rejected','Rejected'][index%9];
      const cost = 4 + (index * 7 % 55);
      const entry = createEntry('products', {name:categories[productIndex%categories.length]+' '+String(productIndex+1).padStart(3,'0'),market,
        currency:currencyFor[market],price:Math.round(cost*(1.20 + (index%5)*0.111)*100)/100,cost,status,sales:19+(index*37)%408,
        compliance:status==='Approved'?'Passed':'Unknown',platform:index%2 ? 'eBay' : 'Amazon',category:'General merchandise'});
      entry.created = new Date(Date.now() - (28-week*7-index%6) * 86_400_000).toISOString();
      entry.updated = entry.created;
      items.push(entry);
      productIndex++;
    }
  });
  const suppliers = ['Pacific Distribution','Northline Supply','Cedar Wholesale','Meridian Trading','Atlas Manufacturers','Bright Harbor'];
  for (let index=0;index<36;index++) {
    items.push(createEntry('suppliers',{name:suppliers[index%suppliers.length]+' '+(index+1),type:'Wholesaler',country:['UK','USA','AUS'][index%3],rating:78+index%18,delivery:3+index%7}));
  }
  for (let index=0; index<109; index++) {
    const entry=createEntry('products',{name:'Earlier research '+(index+1),market:'USA',currency:'USD',price:35+(index%4),cost:27,sales:120,status:index<20?'Approved':'Researching'});
    entry.created=new Date(Date.now()-(31+index%28)*86_400_000).toISOString();
    entry.updated=entry.created;
    items.push(entry);
  }
  for (let index=0; index<32; index++) {
    const entry=createEntry('suppliers',{name:'Earlier supplier '+(index+1),type:'Wholesaler',country:'USA'});
    entry.created=new Date(Date.now()-(31+index%28)*86_400_000).toISOString();
    entry.updated=entry.created;
    items.push(entry);
  }
  items.push(createEntry('tasks',{name:'Review quotations from Pacific Distribution',due:dateOnly(),priority:'Normal',status:'Open'}));
  return items.map(entry => ({...entry,demo:true}));
}
