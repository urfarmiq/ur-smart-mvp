// Relative crop scouting from Sentinel-2 index rasters.
// These classes describe within-field variation, not a diagnosis or an absolute crop-health scale.
function finite(value){return typeof value==='number'&&Number.isFinite(value);}
function pointInRing(point,ring){
 let inside=false;const [x,y]=point;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [xi,yi]=ring[i],[xj,yj]=ring[j];
  const crosses=(yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi;
  if(crosses)inside=!inside;
 }
 return inside;
}
function pointInPolygon(point,geometry){
 if(geometry?.type!=='Polygon'||!Array.isArray(geometry.coordinates)||!geometry.coordinates.length)return false;
 if(!pointInRing(point,geometry.coordinates[0]))return false;
 return !geometry.coordinates.slice(1).some(ring=>pointInRing(point,ring));
}
function quantile(sorted,q){
 if(!sorted.length)return NaN;
 const p=(sorted.length-1)*q,lo=Math.floor(p),hi=Math.ceil(p);
 return sorted[lo]+(sorted[hi]-sorted[lo])*(p-lo);
}
export function classifyRasterZones({pixels,width,height,bounds,geometry,displayRange,resolutionX,resolutionY,minClusterPixels=2,maxZones=12}={}){
 if(!(pixels instanceof Uint8ClampedArray)||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||pixels.length!==width*height*4)throw Error('بيانات صورة المؤشر غير صالحة');
 if(!Array.isArray(bounds)||bounds.length!==2||!bounds.every(p=>Array.isArray(p)&&p.length===2&&p.every(finite)))throw Error('حدود صورة المؤشر غير صالحة');
 if(!Array.isArray(displayRange)||displayRange.length!==2||!displayRange.every(finite)||displayRange[1]<=displayRange[0])throw Error('مقياس المؤشر غير صالح');
 if(geometry?.type!=='Polygon'||!Array.isArray(geometry.coordinates)||!geometry.coordinates.length)throw Error('حدود الحقل غير صالحة');
 const [[south,west],[north,east]]=bounds;
 if(!(north>south&&east>west))throw Error('امتداد الصورة غير صالح');
 const count=width*height,values=new Float32Array(count),classes=new Uint8Array(count),validValues=[];
 const lonStep=(east-west)/width,latStep=(north-south)/height;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const p=y*width+x,at=p*4,alpha=pixels[at+3];
  if(alpha===0)continue;
  const lon=west+(x+.5)*lonStep,lat=north-(y+.5)*latStep;
  if(!pointInPolygon([lon,lat],geometry))continue;
  const value=displayRange[0]+pixels[at]/255*(displayRange[1]-displayRange[0]);
  if(!finite(value))continue;
  values[p]=value;classes[p]=2;validValues.push(value);
 }
 if(validValues.length<3)return {width,height,classes,valid_pixels:validValues.length,lower_pixels:0,middle_pixels:validValues.length,upper_pixels:0,lower_percent:0,middle_percent:100,upper_percent:0,thresholds:null,clusters:[],resolution_x_m:finite(resolutionX)?resolutionX:null,resolution_y_m:finite(resolutionY)?resolutionY:null,note:'العينة المكانية صغيرة جدًا لتقسيم الحقل.'};
 const sorted=validValues.slice().sort((a,b)=>a-b),low=quantile(sorted,.2),high=quantile(sorted,.8),spread=high-low;
 let lower=0,middle=0,upper=0;
 if(sorted[sorted.length-1]-sorted[0]>1e-6){
  for(let i=0;i<count;i++)if(classes[i]){if(values[i]<=low){classes[i]=1;lower++;}else if(values[i]>=high){classes[i]=3;upper++;}else middle++;}
 }else middle=validValues.length;
 const visited=new Uint8Array(count),queue=new Int32Array(count),clusters=[];
 for(let start=0;start<count;start++){
  if(classes[start]!==1||visited[start])continue;
  let head=0,tail=0,minX=width,minY=height,maxX=-1,maxY=-1,sum=0;
  queue[tail++]=start;visited[start]=1;
  while(head<tail){
   const p=queue[head++],x=p%width,y=Math.floor(p/width);sum+=values[p];
   minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
   const neighbours=[x>0?p-1:-1,x+1<width?p+1:-1,y>0?p-width:-1,y+1<height?p+width:-1];
   for(const n of neighbours)if(n>=0&&!visited[n]&&classes[n]===1){visited[n]=1;queue[tail++]=n;}
  }
  if(tail<minClusterPixels)continue;
  const x1=west+minX*lonStep,x2=west+(maxX+1)*lonStep,y1=north-(maxY+1)*latStep,y2=north-minY*latStep;
  const rx=finite(resolutionX)&&resolutionX>0?resolutionX:111320*Math.cos((south+north)/2*Math.PI/180)*lonStep;
  const ry=finite(resolutionY)&&resolutionY>0?resolutionY:110574*latStep;
  clusters.push({id:clusters.length+1,pixels:tail,mean_index:sum/tail,area_m2:tail*rx*ry,area_dunam:tail*rx*ry/2500,bounds:[[y1,x1],[y2,x2]],center:[(y1+y2)/2,(x1+x2)/2]});
 }
 clusters.sort((a,b)=>b.pixels-a.pixels);
 clusters.splice(maxZones);
 const total=validValues.length;
 return {width,height,classes,valid_pixels:total,lower_pixels:lower,middle_pixels:middle,upper_pixels:upper,lower_percent:lower/total*100,middle_percent:middle/total*100,upper_percent:upper/total*100,thresholds:{lower_quantile_20:low,upper_quantile_80:high},clusters,resolution_x_m:finite(resolutionX)?resolutionX:null,resolution_y_m:finite(resolutionY)?resolutionY:null,note:'التقسيم نسبي إلى توزيع قيم المؤشر داخل الحقل، وليس تصنيفًا مطلقًا لصحة المحصول.'};
}
export function colorizeZoneClasses(classes,sourcePixels){
 if(!(classes instanceof Uint8Array)||!(sourcePixels instanceof Uint8ClampedArray)||sourcePixels.length!==classes.length*4)throw Error('بيانات مناطق الحقل غير متوافقة');
 const out=new Uint8ClampedArray(sourcePixels.length),palette={1:[218,72,57,145],2:[239,195,70,85],3:[45,145,91,105]};
 for(let i=0;i<classes.length;i++){
  const color=palette[classes[i]],at=i*4;
  if(!color||sourcePixels[at+3]===0)continue;
  out[at]=color[0];out[at+1]=color[1];out[at+2]=color[2];out[at+3]=Math.min(color[3],sourcePixels[at+3]);
 }
 return out;
}
