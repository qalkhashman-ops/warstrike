// Flies the web game's own flight code and prints where each jet ends up. parity.lua does the same with the port.
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const root = process.cwd(); let s = fs.readFileSync('js/entities/aircraft.js', 'utf8').replace(/^import .*$/gm, '').replace(/export /g, '');
s = `import * as THREE from '${pathToFileURL(root + '/lib/three/three.module.min.js')}';import {WORLD,MACH,PACE,capOf} from '${pathToFileURL(root + '/js/config.js')}';import {AIRCRAFT} from '${pathToFileURL(root + '/js/aircraft/index.js')}';
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)},rand=()=>.5,damp=(k,dt)=>1-Math.exp(-k*dt),say=()=>{},enemiesOf=()=>[],FWD=new THREE.Vector3(0,0,-1),UP=new THREE.Vector3(0,1,0),RIGHT=new THREE.Vector3(1,0,0),G={scene:{add(){}},aircraft:[],missiles:[],ground:[],camera:{position:new THREE.Vector3(1e6,0,0)},shake:0,time:0},S={},buzz=()=>{};
class Vapor{stop(){}} class Plasma{} const surfaceAt=()=>0,heightAt=()=>0,canopyAt=()=>0,waterAt=()=>true,clearAir=()=>1,bumps=()=>0,SKY={t:{night:0}},hitsBuilding=()=>null,MAP={x:0,z:0,west:0},reach=()=>0,signature=()=>1,knows=()=>true,tuned=id=>AIRCRAFT[id];
const aircraftModel=()=>({root:new THREE.Group(),feet:2});
` + s + `
Math.random=()=>.25; const o=[];
for(const id of ['a10','f117','f35','su57','b1b','f22','j20','f15ex','j36','ngf','sr72'])for(const [k,plan] of Object.entries({pull:t=>[1,0,0,true,1],weave:t=>[.6*Math.sin(t),Math.sin(t*.7),.3*Math.cos(t),t>4,.8],climb:t=>[t<2?.5:.02,t<1?.3:0,0,false,1],dodge:t=>[0,0,0,false,.9]})){
 const p=new Aircraft(id,0,true); p.spawn(new THREE.Vector3(0,3000,0),new THREE.Vector3(0,0,-1),Math.min(230,p.spec.vmax*.9)); if(k==='dodge'&&p.spec.tvc>.5)p.dodge();
 for(let i=0;i<600;i++){const t=i/60,[a,b,c,d,e]=plan(t);Object.assign(p.ctl,{pitch:a,roll:b,yaw:c,boost:d&&!p.spec.noAB,thr:e,over:0});p.off=99;p.age=t;p.physics(1/60);if(p.special===null&&0)break}
 o.push([id,k,p.pos.x,p.pos.y,p.pos.z,p.speed,p.g].join(' '))}
console.log(o.join('\\n'))`; fs.writeFileSync('/tmp/parity_run.mjs', s); await import('/tmp/parity_run.mjs');
