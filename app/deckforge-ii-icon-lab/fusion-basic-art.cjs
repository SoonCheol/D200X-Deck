'use strict';
// Independently drawn vector primitives, visually reviewed against local references.
// Source images and private original artwork are not bundled.
const gray='#c9cdd1',blue='#69bfff',light='#aedfff',mid='#88cbf4',dark='#559dcc',green='#55cf7b';
const path=(d,c=gray,w=2.4)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linejoin="round" stroke-linecap="round"/>';
const poly=(points,fill)=>'<polygon points="'+points+'" fill="'+fill+'"/>';
const rect=(x,y,w,h,fill)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+fill+'"/>';
const dot=(x,y,c=blue)=>rect(x-2.7,y-2.7,5.4,5.4,c);
const arrow=(x,y,dir,c=blue)=>'<path d="M'+x+' '+y+' l'+(dir*8)+' -5 v10 z" fill="'+c+'"/>';
const art={
 Extrude:poly('8,16 20,5 54,5 43,16',light)+poly('8,16 43,16 43,56 8,56',mid)+poly('43,16 54,5 54,45 43,56',dark)+poly('8,58 43,58 54,47 54,54 43,63 8,63',gray)+path('M60 55 V11','#fff',2)+poly('55,13 60,5 65,13','#fff'),
 Revolve:'<path d="M4 30 Q32 8 60 30 L48 41 Q32 26 16 41 Z" fill="'+light+'"/><path d="M4 30 L16 41 V59 L4 47 Z" fill="'+dark+'"/><path d="M16 41 Q32 26 48 41 V59 Q32 45 16 59 Z" fill="'+mid+'"/><path d="M48 41 L60 30 V47 L48 59 Z" fill="'+gray+'"/>'+path('M8 17 Q32 0 56 15','#fff',2)+poly('5,9 3,20 14,17','#fff'),
 Sweep:'<path d="M13 4 H36 L22 17 H54 Q62 17 62 25 V44 L48 59 V33 H17 Q4 33 4 24 V15 Q4 8 13 4Z" fill="'+mid+'"/>'+poly('36,4 36,17 22,17',dark)+'<path d="M4 25 Q7 32 17 32 H32 L22 43 H17 Q4 43 4 35Z" fill="'+dark+'"/>'+rect(24,36,24,26,gray),
 SolidLoft:poly('4,5 60,5 60,43 44,55 20,55 4,43',mid)+poly('4,5 23,33 41,33 60,5',light)+poly('4,5 23,33 20,55 4,43',dark)+poly('60,5 41,33 44,55 60,43',dark)+'<circle cx="32" cy="46" r="16" fill="'+gray+'" stroke="#f1f2f3" stroke-width="2"/>',
 Offset:path('M61 9 H25 A23 23 0 0 0 25 55 H61',blue)+path('M61 19 H27 A13 13 0 0 0 27 45 H61'),
 ShapeRectangleTwoPoint:path('M9 12 H56 V52 H9 Z')+dot(9,12)+dot(56,52),
 ShapeRectangleThreePoint:path('M32 4 L59 29 35 58 6 34 Z')+dot(32,4)+dot(59,29)+dot(6,34),
 ShapeRectangleCenter:path('M8 12 H56 V52 H8 Z')+dot(32,32)+dot(56,52),
 SketchMidpointLine:path('M4 60 L60 4')+dot(32,32),
 SketchCreate:path('M6 5 H56 V56 H6 Z')+path('M20 18 H45 M20 18 V42 M20 42 Q44 40 45 18')+dot(6,5,gray)+dot(56,5,gray)+dot(6,56,gray)+dot(20,18,gray)+dot(45,18,gray)+dot(20,42,gray)+rect(46,38,9,26,green)+rect(37,47,27,9,green),
 SketchDimension:path('M5 7 V57 M59 7 V57')+path('M10 22 H54',blue)+arrow(6,22,1)+arrow(58,22,-1),
 FilletSketchCmd:path('M6 39 V61 M39 6 H61')+path('M6 39 A33 33 0 0 1 39 6',blue),
 ChamferSketchEqualDistance:path('M10 36 V56 M36 10 H55')+path('M10 36 L36 10',blue),
 MirrorCommand:poly('31,7 7,56 31,56',gray)+poly('33,7 33,56 57,56',mid)
};
function basicIcon(id){if(!Object.hasOwn(art,id))return null;return 'data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'+art[id]+'</svg>').toString('base64');}
module.exports={basicIcon};
