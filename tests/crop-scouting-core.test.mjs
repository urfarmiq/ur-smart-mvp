import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyRasterZones,colorizeZoneClasses} from '../crop-scouting-core.mjs';

const square={type:'Polygon',coordinates:[[[0,0],[4,0],[4,4],[0,4],[0,0]]]};
function image(values,width,height){
 const pixels=new Uint8ClampedArray(width*height*4);
 values.forEach((v,i)=>{pixels[i*4]=v;pixels[i*4+3]=255;});
 return pixels;
}
test('classifies relative within-field variation and groups adjacent lower-index pixels',()=>{
 const pixels=image([0,0,0,255,0,0,0,255,0,0,255,255,255,255,255,255],4,4);
 const result=classifyRasterZones({pixels,width:4,height:4,bounds:[[0,0],[4,4]],geometry:square,displayRange:[-.2,.8],resolutionX:20,resolutionY:20});
 assert.equal(result.valid_pixels,16);
 assert.ok(result.lower_pixels>0);
 assert.ok(result.upper_pixels>0);
 assert.ok(result.clusters.length>=1);
 assert.equal(result.clusters[0].pixels,8);
 assert.equal(result.clusters[0].area_m2,3200);
 assert.equal(result.clusters[0].area_dunam,1.28);
 assert.ok(result.note.includes('نسبي'));
});
test('separates a repeated lower-value group from a smaller upper-value group when quantiles tie',()=>{
 const pixels=image([...Array(13).fill(0),...Array(3).fill(255)],4,4);
 const result=classifyRasterZones({pixels,width:4,height:4,bounds:[[0,0],[4,4]],geometry:square,displayRange:[-.2,.8]});
 assert.equal(result.lower_pixels,13);
 assert.equal(result.upper_pixels,3);
 assert.equal(result.middle_pixels,0);
 assert.equal(result.clusters[0].pixels,13);
});
test('excludes transparent pixels and pixels outside the field polygon',()=>{
 const pixels=image([0,0,0,0,0,0,0,0,0],3,3);
 pixels[3]=0;
 const geometry={type:'Polygon',coordinates:[[[0,0],[2,0],[2,3],[0,3],[0,0]]]};
 const result=classifyRasterZones({pixels,width:3,height:3,bounds:[[0,0],[3,3]],geometry,displayRange:[0,1]});
 assert.equal(result.valid_pixels,5);
});
test('uniform valid raster remains middle class instead of inventing weak zones',()=>{
 const pixels=image(Array(9).fill(120),3,3);
 const result=classifyRasterZones({pixels,width:3,height:3,bounds:[[0,0],[3,3]],geometry:{type:'Polygon',coordinates:[[[0,0],[3,0],[3,3],[0,3],[0,0]]]},displayRange:[-.2,.8]});
 assert.equal(result.lower_pixels,0);
 assert.equal(result.upper_pixels,0);
 assert.equal(result.middle_pixels,9);
 assert.equal(result.clusters.length,0);
});
test('zone overlay preserves invalid transparency and paints the three relative classes',()=>{
 const classes=new Uint8Array([1,2,3,0]);
 const source=new Uint8ClampedArray([0,0,0,255,0,0,0,255,0,0,0,255,0,0,0,0]);
 const out=colorizeZoneClasses(classes,source);
 assert.deepEqual([...out.slice(0,4)],[218,72,57,145]);
 assert.deepEqual([...out.slice(4,8)],[239,195,70,85]);
 assert.deepEqual([...out.slice(8,12)],[45,145,91,105]);
 assert.deepEqual([...out.slice(12,16)],[0,0,0,0]);
});
