// Tiny, deterministic, baseline 4:4:4 JPEG of a 32×32 red square. No user data, library or external source.
export function redJpeg(){
 const bytes:number[]=[255,216];
 const segment=(marker:number,data:number[])=>{const length=data.length+2;bytes.push(255,marker,length>>8,length&255,...data);};
 segment(224,[74,70,73,70,0,1,1,0,0,1,0,1,0,0]); // JFIF
 segment(219,[0,...Array(64).fill(8)]);
 segment(192,[8,0,32,0,32,3,1,17,0,2,17,0,3,17,0]);
 segment(196,[0,0,0,0,12,...Array(12).fill(0),...Array.from({length:12},(_,i)=>i)]); // DC 12 four-bit codes
 segment(196,[16,1,...Array(15).fill(0),0]); // AC EOB
 segment(218,[3,1,0,2,0,3,0,0,63,0]);
 let bits='';
 for(let block=0;block<16;block++){
  for(const diff of (block===0?[-52,-43,127]:[0,0,0])){
   const size=diff===0?0:Math.floor(Math.log2(Math.abs(diff)))+1;
   bits+=size.toString(2).padStart(4,'0');
   if(size)bits+=(diff<0?((1<<size)-1+diff):diff).toString(2).padStart(size,'0');
   bits+='0';
  }
 }
 bits=bits.padEnd(Math.ceil(bits.length/8)*8,'1');
 for(let i=0;i<bits.length;i+=8){const v=parseInt(bits.slice(i,i+8),2);bytes.push(v);if(v===255)bytes.push(0);}
 bytes.push(255,217);return Buffer.from(bytes);
}
