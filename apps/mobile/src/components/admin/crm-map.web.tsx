import { useEffect, useRef, useState } from 'react';

import type { CrmMapPoint } from './crm-map';

export type { CrmMapPoint } from './crm-map';

// Leaflet with 2GIS tiles inside an iframe: no extra npm package, the map lives only on the web admin.
const html = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{margin:0;height:100%;font-family:Onest,system-ui,sans-serif}
.pin{width:16px;height:16px;border-radius:50%;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);box-sizing:content-box;color:#fff;font:700 11px/16px system-ui;text-align:center}
.pin.n{width:22px;height:22px;line-height:22px}.pin.f{outline:3px solid #1D1B19}</style></head>
<body><div id="m"></div><script>
var map=L.map('m',{zoomControl:true}).setView([42.8746,74.6122],12);
L.tileLayer('https://tile{s}.maps.2gis.com/tiles?x={x}&y={y}&z={z}&v=1',{subdomains:'0123',maxZoom:18,attribution:'© 2ГИС'}).addTo(map);
var layer=L.layerGroup().addTo(map),fitted=false;
window.addEventListener('message',function(e){var d=e.data;if(!d||d.type!=='points')return;layer.clearLayers();var route=[],all=[];
d.points.forEach(function(p){var cls='pin'+(p.order?' n':'')+(p.focus?' f':'');
var m=L.marker([p.lat,p.lng],{icon:L.divIcon({className:'',html:'<div class="'+cls+'" style="background:'+p.color+'">'+(p.order||'')+'</div>',iconSize:p.order?[28,28]:[22,22]})});
m.bindTooltip(p.label.replace(/[<>&]/g,''));m.on('click',function(){parent.postMessage({type:'crm-pick',id:p.id},'*')});m.addTo(layer);all.push([p.lat,p.lng]);if(p.order)route[p.order-1]=[p.lat,p.lng];});
route=route.filter(Boolean);if(route.length>1)L.polyline(route,{color:d.routeColor,weight:3,dashArray:'6 5'}).addTo(layer);
if(d.focus){map.setView([d.focus.lat,d.focus.lng],Math.max(map.getZoom(),15));}else if(!fitted&&all.length){map.fitBounds(all,{padding:[24,24],maxZoom:15});fitted=true;}});
parent.postMessage({type:'crm-ready'},'*');
</script></body></html>`;

export function CrmMap({ points, routeColor, focus, onPick, height = 440 }: { points: CrmMapPoint[]; routeColor: string; focus?: { lat: number; lng: number } | null; onPick: (id: string) => void; height?: number }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const pick = useRef(onPick);
  pick.current = onPick;

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      if (e.data?.type === 'crm-ready') setReady(true);
      if (e.data?.type === 'crm-pick' && typeof e.data.id === 'string') pick.current(e.data.id);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (ready) ref.current?.contentWindow?.postMessage({ type: 'points', points, routeColor, focus: focus ?? null }, '*');
  }, [ready, points, routeColor, focus]);

  return <iframe ref={ref} title="Карта магазинов" srcDoc={html} style={{ border: 0, width: '100%', height, borderRadius: 16 }} />;
}
