export const nameKey=s=>String(s||'').normalize('NFKC').trim().toLowerCase().replace(/[\s_-]+/g,' ');
export const fileKey=s=>nameKey(String(s).replace(/\.(png|jpe?g)$/i,''));
export function selectAsset(page,guest,inviter){if(page.mode==='fixed')return page.fixed;const name=page.match==='holder'?guest.name:(inviter||guest.name);const key=nameKey(name);const matches=page.assets.filter(a=>a.key===key);if(matches.length!==1)throw Error(`Page artwork ${matches.length?'ambiguous':'missing'} for ${name}`);return matches[0].id;}
export function qrBox(w,h,qr){const size=Math.min(w*qr.size/100,w,h);return {size,x:Math.max(0,Math.min(w-size,w*qr.x/100)),y:Math.max(0,Math.min(h-size,h*qr.y/100))};}
