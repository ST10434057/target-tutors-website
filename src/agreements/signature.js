export function validateSignatureDrawing(input){
  const width=Number(input?.width),height=Number(input?.height),strokes=input?.strokes;
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<220||width>1600||height<90||height>900||!Array.isArray(strokes)||strokes.length<1||strokes.length>30)throw Object.assign(new Error('signature_required'),{status:422});
  const clean=[];let total=0,length=0,minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const stroke of strokes){if(!Array.isArray(stroke)||stroke.length<2||stroke.length>1200)continue;const out=[];let prev=null;for(const p of stroke){const x=Number(p?.x),y=Number(p?.y);if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>width||y>height)continue;const q={x:+(x/width).toFixed(5),y:+(y/height).toFixed(5)};out.push(q);total++;minX=Math.min(minX,q.x);maxX=Math.max(maxX,q.x);minY=Math.min(minY,q.y);maxY=Math.max(maxY,q.y);if(prev)length+=Math.hypot(q.x-prev.x,q.y-prev.y);prev=q;}if(out.length>=2)clean.push(out);}
  if(total<14||clean.length<1||(maxX-minX)<0.10||(maxY-minY)<0.045||length<0.30)throw Object.assign(new Error('signature_too_small'),{status:422});
  return{width,height,strokes:clean,pointCount:total,bounds:{minX,minY,maxX,maxY},pathLength:+length.toFixed(5)};
}
