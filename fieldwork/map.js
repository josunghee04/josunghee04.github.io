import "../assets/leaflet/leaflet.js";

const L = window.L;
const css = document.createElement("link");
css.rel = "stylesheet";
css.href = new URL("../assets/leaflet/leaflet.css", import.meta.url);
document.head.prepend(css);

export function createMap(records, current, choose){
  const box = document.getElementById("mapbox");
  const canvas = document.getElementById("kmap");
  const fallback = box.querySelector(".map-fallback");
  const retry = box.querySelector(".map-retry");
  const credit = document.getElementById("map-credit");
  const controls = document.getElementById("mapzoom");
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const coords = i => L.latLng(records[i].lat, records[i].lon);
  const bounds = L.latLngBounds(records.map((_,i) => coords(i)));
  const map = L.map(canvas, {
    zoomControl:false, minZoom:3, maxZoom:19, zoomSnap:.25,
    scrollWheelZoom:matchMedia("(min-width:901px) and (min-height:560px)").matches,
    zoomAnimation:!reduced.matches, fadeAnimation:!reduced.matches,
    attributionControl:true, worldCopyJump:true
  });
  map.attributionControl.setPrefix('<a href="https://leafletjs.com/">Leaflet</a>');
  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom:19, keepBuffer:1,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
  });
  const markers = L.layerGroup().addTo(map);
  let groups = [], overview = true;

  // 가까운 기록을 화면 거리로 묶되, 같은 장소의 여러 날짜는 항상 함께 둔다.
  function cluster(project){
    const result = [];
    const radius = box.clientHeight < 205 ? 32 : 43;
    records.forEach((_, i) => {
      const pt = project(coords(i));
      let group = result.find(g => g.xy.distanceTo(pt) < radius);
      if(!group){
        group = {xy:pt, ids:[], area:L.latLngBounds([])};
        result.push(group);
      }
      group.ids.push(i);
      group.area.extend(coords(i));
    });
    return result;
  }

  function activate(group){
    const {ids, area} = group;
    const index = ids.indexOf(current());
    if(fallback.hidden && !area.getNorthEast().equals(area.getSouthWest())){
      if(index < 0) choose(ids[0]);
      const padding = Math.max(36,box.clientHeight*.2);
      map.fitBounds(area, {padding:[36,padding], maxZoom:Math.min(19,map.getZoom()+4), animate:!reduced.matches});
    }else{
      choose(ids[(index+1)%ids.length]);
    }
  }

  function highlight(){
    for(const group of groups){
      const {el,ids,area} = group;
      const selected = ids.includes(current());
      const site = records[selected ? current() : ids[0]];
      const {x,y} = fallback.hidden ? map.latLngToContainerPoint(area.getCenter()) : group.xy;
      const label = el.querySelector("span");
      label.textContent = site.label || site.name;
      const room = label.offsetWidth + 24;
      el.dataset.side = x < room ? "e" : x > box.clientWidth - room ? "w" : site.side;
      const besideControls = !controls.hidden && el.dataset.side === "e" && x + room > controls.offsetLeft;
      const offset = besideControls ? Math.max(0,controls.offsetTop + controls.offsetHeight + 18 - y) : 0;
      label.style.transform = offset ? `translateY(${offset}px)` : "";
      el.classList.toggle("on", selected);
      el.setAttribute("aria-pressed", selected);
      group.marker?.setZIndexOffset(selected ? 1000 : 0);
    }
  }

  function draw(){
    markers.clearLayers();
    const offline = !fallback.hidden;
    fallback.querySelectorAll("button").forEach(b => b.remove());
    groups = cluster(offline ? outlinePoint : point => map.latLngToLayerPoint(point));
    for(const group of groups){
      const {ids,area} = group;
      const multiple = ids.length > 1;
      const separate = !offline && !area.getNorthEast().equals(area.getSouthWest());
      const className = multiple ? "pin multiple" : "pin";
      const names = [...new Set(ids.map(i => records[i].name))].join(", ");
      const hint = separate ? " · 확대" : multiple ? " · 누르면 다음 기록" : "";
      let el;
      if(offline){
        el = document.createElement("button");
        el.type = "button";
        el.className = className;
        el.style.left = group.xy.x + "px";
        el.style.top = group.xy.y + "px";
        fallback.append(el);
      }else{
        const icon = L.divIcon({className, iconSize:[44,44], html:""});
        group.marker = L.marker(area.getCenter(), {icon, autoPanOnFocus:false}).addTo(markers);
        el = group.marker.getElement();
        el.onkeydown = e => {
          if(e.key === "Enter" || e.key === " "){ e.preventDefault(); e.stopPropagation(); activate(group); }
        };
      }
      group.el = el;
      el.setAttribute("aria-label", names + " · " + ids.length + "건" + hint);
      el.innerHTML = (multiple ? "<b>" + ids.length + "</b>" : "") + "<span></span>";
      el.onclick = () => activate(group);
    }
    highlight();
  }

  function select(){
    if(!box.clientWidth) return;
    highlight();
    if(!fallback.hidden) return;
    // 카드 전환은 현재 확대 단계를 유지하고, 화면 밖의 지점만 안으로 옮긴다.
    const pt = coords(current()), pos = map.latLngToContainerPoint(pt);
    if(pos.x < 34 || pos.x > box.clientWidth-34 || pos.y < 35 || pos.y > box.clientHeight-33){
      map.panTo(pt, {animate:false});
    }
  }

  function reset(){
    const zoom = Math.min(7, map.getBoundsZoom(bounds,false,[80,Math.min(120,box.clientHeight*.45)]));
    // 경도는 국토 중앙에 두고, 위도는 가장 북쪽과 남쪽 기록의 가운데에 맞춘다.
    map.setView([bounds.getCenter().lat,127.7],zoom,{animate:false});
    overview = true;
  }

  function resize(){
    if(!box.clientWidth || !box.clientHeight) return;
    if(!fallback.hidden){ draw(); return; }
    map.invalidateSize({animate:false});
    if(overview) reset();
    select();
  }

  controls.onclick = e => {
    const action = e.target.closest("button")?.dataset.z;
    if(action === "fit") reset();
    if(action === "out") map.zoomOut();
    if(action === "in"){
      const target = coords(current());
      if(map.getBounds().contains(target)) map.setView(target,map.getZoom()+1);
      else map.zoomIn();
    }
  };
  reset();
  map.on("zoomstart dragstart", () => { overview = false; });
  map.on("moveend", highlight);
  map.on("zoomend", () => {
    controls.querySelector('[data-z="out"]').disabled = map.getZoom() <= map.getMinZoom();
    controls.querySelector('[data-z="in"]').disabled = map.getZoom() >= map.getMaxZoom();
    draw();
  });
  controls.querySelector('[data-z="fit"]').disabled = false;
  controls.querySelector('[data-z="out"]').disabled = false;

  // 타일 서버에 연결할 수 없을 때만 기존 경계도와 해당 투영식을 사용한다.
  function outlinePoint({lat,lng}){
    const w = box.clientWidth, h = box.clientHeight, k = Math.min(w/734,h/660);
    return L.point(w/2 + ((lng-124.55)*Math.cos(Math.PI/5)*108-323)*k,
                   h/2 + ((38.66-lat)*108-314)*k);
  }
  async function showOutline(){
    if(!fallback.hidden) return;
    fallback.hidden = false;
    canvas.hidden = controls.hidden = true;
    retry.hidden = false;
    credit.textContent = "경계 · 통계청(SGIS), 공공누리 제1유형 · Natural Earth";
    draw();
    if(fallback.querySelector("svg")) return;
    try{
      const response = await fetch("fieldwork/boundaries.svg");
      if(!response.ok) throw Error(response.status);
      const svg = new DOMParser().parseFromString(await response.text(),"image/svg+xml").querySelector("svg");
      fallback.prepend(svg);
    }catch{
      credit.textContent = "지도를 불러오지 못했습니다.";
    }
  }
  let loaded = 0, failed = 0;
  tiles.on("loading", () => { loaded = failed = 0; });
  tiles.on("tileload", () => loaded++);
  tiles.on("tileerror", () => failed++);
  tiles.on("load", () => { if(failed && !loaded) showOutline(); });
  function start(){
    fallback.hidden = retry.hidden = true;
    canvas.hidden = controls.hidden = false;
    credit.textContent = "";
    resize();
    draw();
    tiles.addTo(map);
  }
  retry.onclick = () => { tiles.remove(); start(); };
  new ResizeObserver(resize).observe(box);
  start();
  return {select, resize};
}
