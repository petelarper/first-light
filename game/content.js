// What the game is made of: things to photograph, moments of light, levels, badges, daily challenges and assignments.
// Only facts and words here. How a picture is judged is in score.js, how progress adds up in progress.js.

// ---- Things to photograph ----
// top: metres above the sea. up: metres above the ground (used where top is missing). tall, wide: the part worth filling a picture with.
// Summits were matched to the highest point of the page's own terrain (tests/peaks.js); buildings stand where the city's own models stand.
const S = (id, name, region, lat, lon, o) => ({ id, name, region, lat, lon, tall: 300, wide: 600, ...o });
export const SUBJECTS = [
  S('golden-gate', 'Golden Gate Bridge', 'san-francisco', 37.8202, -122.47843, { top: 150, tall: 227, wide: 1280, city: true, near: [[37.81449, -122.47765], [37.8259, -122.4792]] }),
  S('bay-bridge', 'Bay Bridge', 'san-francisco', 37.79805, -122.378, { top: 120, tall: 160, wide: 2800, city: true }),
  S('transamerica', 'Transamerica Pyramid', 'san-francisco', 37.795166, -122.402786, { up: 240, tall: 260, wide: 53, city: true }),
  S('salesforce', 'Salesforce Tower', 'san-francisco', 37.789775, -122.396931, { up: 310, tall: 326, wide: 52, city: true }),
  S('coit', 'Coit Tower', 'san-francisco', 37.802373, -122.405834, { up: 60, tall: 64, wide: 21, city: true }),
  S('sutro', 'Sutro Tower', 'san-francisco', 37.755207, -122.452828, { up: 280, tall: 298, wide: 40, city: true }),
  S('ferry', 'Ferry Building', 'san-francisco', 37.795514, -122.39347, { up: 66, tall: 72, wide: 200, city: true }),
  S('palace', 'Palace of Fine Arts', 'san-francisco', 37.80292, -122.448386, { up: 44, tall: 49, wide: 60, city: true }),
  S('city-hall', 'City Hall', 'san-francisco', 37.779274, -122.419256, { up: 85, tall: 92, wide: 124, city: true }),
  S('painted', 'Painted houses', 'san-francisco', 37.776216, -122.432829, { up: 10, tall: 14, wide: 50, city: true }),
  S('windmill', 'Dutch Windmill', 'san-francisco', 37.770441, -122.509406, { up: 17, tall: 23, wide: 24, city: true }),
  S('alcatraz', 'Alcatraz', 'san-francisco', 37.826254, -122.422295, { up: 18, tall: 60, wide: 500, city: true }),
  S('angel-island', 'Angel Island', 'san-francisco', 37.86152, -122.43091, { top: 239, tall: 239, wide: 1900 }),
  S('tamalpais', 'Mount Tamalpais', 'san-francisco', 37.92911, -122.57781, { top: 781, tall: 500, wide: 3000 }),
  S('diablo', 'Mount Diablo', 'san-francisco', 37.88169, -121.91431, { top: 1172, tall: 800, wide: 6000 }),
  S('humpback', 'Humpback Mountain', 'virginia', 37.94888, -78.89911, { top: 1108, tall: 400, wide: 2500 }),
  S('three-ridges', 'Three Ridges', 'virginia', 37.8582, -78.98385, { top: 1209, tall: 600, wide: 3000 }),
  S('the-priest', 'The Priest', 'virginia', 37.81962, -79.06239, { top: 1239, tall: 700, wide: 3000 }),
  S('bucks-elbow', 'Bucks Elbow Mountain', 'virginia', 38.10518, -78.74411, { top: 961, tall: 500, wide: 3000 }),
  S('elliott-knob', 'Elliott Knob', 'virginia', 38.16641, -79.31389, { top: 1360, tall: 600, wide: 3000 }),
  S('old-rag', 'Old Rag', 'virginia', 38.55189, -78.31481, { top: 1001, tall: 500, wide: 2500 }),
  S('hawksbill', 'Hawksbill', 'virginia', 38.55522, -78.3953, { top: 1232, tall: 500, wide: 2500 }),
  S('massanutten', 'Massanutten Peak', 'virginia', 38.39294, -78.77, { top: 891, tall: 500, wide: 2500 }),
  S('half-dome', 'Half Dome', 'yosemite', 37.7459, -119.53309, { top: 2692, tall: 700, wide: 900 }),
  S('el-capitan', 'El Capitan', 'yosemite', 37.734, -119.6377, { top: 2300, tall: 900, wide: 1200 }),
  S('sentinel-rock', 'Sentinel Rock', 'yosemite', 37.72878, -119.59448, { top: 2138, tall: 500, wide: 400 }),
  S('north-dome', 'North Dome', 'yosemite', 37.7567, -119.55987, { top: 2297, tall: 500, wide: 700 }),
  S('clouds-rest', 'Clouds Rest', 'yosemite', 37.76789, -119.48917, { top: 3024, tall: 900, wide: 2000 }),
  S('mount-hoffmann', 'Mount Hoffmann', 'yosemite', 37.8468, -119.51049, { top: 3302, tall: 500, wide: 1500 }),
  S('zoroaster', 'Zoroaster Temple', 'grand-canyon', 36.11892, -112.04509, { top: 2168, tall: 500, wide: 700 }),
  S('vishnu', 'Vishnu Temple', 'grand-canyon', 36.08901, -111.93522, { top: 2273, tall: 700, wide: 900 }),
  S('wotans', 'Wotans Throne', 'grand-canyon', 36.1045, -111.96013, { top: 2359, tall: 500, wide: 2000 }),
  S('isis', 'Isis Temple', 'grand-canyon', 36.14126, -112.13761, { top: 2104, tall: 500, wide: 900 }),
  S('cheops', 'Cheops Pyramid', 'grand-canyon', 36.12036, -112.12027, { top: 1647, tall: 400, wide: 900 }),
  S('le-conte', 'Mount Le Conte', 'great-smokies', 35.65428, -83.43663, { top: 2009, tall: 700, wide: 3000 }),
  S('chimney-tops', 'Chimney Tops', 'great-smokies', 35.62946, -83.47779, { top: 1455, tall: 300, wide: 500 }),
  S('mount-guyot', 'Mount Guyot', 'great-smokies', 35.70521, -83.25747, { top: 2018, tall: 700, wide: 3000 }),
  S('kuwohi', 'Kuwohi', 'great-smokies', 35.56271, -83.49861, { top: 2025, tall: 500, wide: 3000 }),
];
export const SUBJECT = Object.fromEntries(SUBJECTS.map(s => [s.id, s]));
export const REGION = { virginia: 'Virginia', 'san-francisco': 'San Francisco Bay', yosemite: 'Yosemite', 'grand-canyon': 'Grand Canyon', 'great-smokies': 'Smokies' };

// ---- Moments of light. score.js says when each is there ----
export const MOMENTS = [
  ['sun-edge', 'Sun on the ridge', 'Have the sun in the picture just as it touches the hills or the sea.'],
  ['first-sun', 'First sun', 'Shoot within five minutes after the sun first reaches where you stand.'],
  ['alpenglow', 'Last light on the peaks', 'Stand in shadow while the land in front of you is still lit.'],
  ['behind', 'Lined up', 'Put a low sun within a degree of something in the field guide.'],
  ['silhouette', 'Silhouette', 'Shoot a subject against the bright sky, with a low sun behind it.'],
  ['afterglow', 'Afterglow', 'Shoot high or middle cloud 5 to 25 minutes after sunset, or before sunrise.'],
  ['blue-hour', 'Blue hour', 'Shoot while the sun is 4 to 7 degrees below the horizon.'],
  ['city-lights', 'City lights', 'Catch San Francisco in blue hour, with a subject in the picture.'],
  ['sun-path', 'Path of light', 'Face a low sun over open water.'],
  ['side-light', 'Side light', 'Shoot across a low sun, so every fold in the land shows.'],
  ['long-shadow', 'Long shadows', 'Turn your back to a sun less than 6 degrees up.'],
  ['layers', 'Layer on layer', 'Get four or more ridges, one behind another, under a low sun.'],
  ['fog', 'Above the fog', 'Stand over low fog with the sun up. Low fog is one of the skies.'],
  ['close', 'Pulled close', 'Fill a third of the picture with a subject, at 135 mm or longer.'],
  ['air', 'From the air', 'Shoot in golden light from at least 300 feet up.'],
  ['turning', 'Turning of the year', 'Shoot a sunrise or sunset within a day of a solstice.'],
].map(([id, name, how]) => ({ id, name, how }));
export const MOMENT = Object.fromEntries(MOMENTS.map(m => [m.id, m]));

// ---- Levels. Nothing a scout needs is ever locked: levels bring a title and ways to print a picture ----
export const xpFor = n => 240 * (n - 1) + 70 * (n - 1) * (n - 1);   // in all, to reach level n
export const levelAt = xp => { let n = 1; while (xp >= xpFor(n + 1)) n++; return n; };
const TITLES = [[1, 'First roll'], [2, 'Early riser'], [4, 'Hill walker'], [6, 'Light chaser'], [8, 'Ridge regular'], [11, 'Golden hour hand'], [14, 'Weather reader'], [17, 'Field photographer'], [21, 'Master of dusk'], [26, 'Keeper of the light']];
export const titleOf = n => TITLES.filter(t => t[0] <= n).pop()[1];
export const PRINTS = [
  { id: 'plain', name: 'Plain', level: 1 }, { id: 'border', name: 'White border', level: 2 }, { id: 'notes', name: 'Field notes', level: 3 },
  { id: 'postcard', name: 'Postcard', level: 5 }, { id: 'wide', name: 'Wide', level: 7 }, { id: 'night', name: 'Dark mat', level: 10 },
];
export const GRADES = [[92, 'Cover shot'], [87, 'Portfolio'], [65, 'Keeper'], [45, 'Solid'], [0, 'Test shot']];
export const gradeOf = s => GRADES.find(g => s >= g[0])[1];

// ---- What a challenge can ask for. meets() in score.js checks these, one by one, and hint() words the first one missing ----
// near: [lat, lon, metres], subject: id, moment: id, sun: [lowest, highest altitude], half: 'am' | 'pm', mm: [from, to], score: least, region: id,
// into: true (toward the sun) | false (away from it), gone: minutes from the sun going (or, in the morning, coming), level: true, walk: metres from a named place, fresh: a spot not shot before
const GOLD = [-1, 8], BLUE = [-7, -3.5];

// ---- Assignments: longer jobs, always open ----
export const ASSIGNMENTS = [
  { id: 'first', name: 'First roll', line: 'Learn the camera, one picture at a time.', inOrder: true, steps: [
    { id: 'any', name: 'Take a picture', line: 'Anywhere, any time of day.', want: {} },
    { id: 'gold', name: 'Take one in golden light', line: 'The sun is under 8 degrees up. Drag the time to find it.', want: { sun: GOLD } },
    { id: 'thing', name: 'Photograph something in the field guide', line: 'A summit, a bridge or a building.', want: { any: true } },
    { id: 'good', name: 'Score 70 or more', line: 'After each picture, the tip says what would lift it.', want: { score: 70 } }] },
  { id: 'home', name: 'Home ground', region: 'virginia', line: 'The Blue Ridge from both sides.', steps: [
    { id: 'carter', name: 'Last sun from Carter Overlook', line: 'Face the Blue Ridge within 15 minutes of the sun going.', want: { near: [38.00243, -78.47366, 700], gone: 15, half: 'pm' } },
    { id: 'crozet', name: 'Evening gold at Crozet', line: 'Look up at the mountains from the vineyards.', want: { near: [38.062224, -78.728561, 700], sun: GOLD, half: 'pm' } },
    { id: 'rocks', name: 'Sun on the ridge at Humpback Rocks', line: 'Catch it as it touches the hills.', want: { near: [37.9612, -78.9006, 500], moment: 'sun-edge' } },
    { id: 'rockfish', name: 'First sun over Rockfish Valley', line: 'Be there within 15 minutes of the sun coming up.', want: { near: [38.01823, -78.87169, 700], gone: 15, half: 'am' } },
    { id: 'roost', name: 'Four ridges from Ravens Roost', line: 'A longer lens stacks them up.', want: { near: [37.93376, -78.95274, 500], moment: 'layers' } }] },
  { id: 'gate', name: 'The Gate, four ways', region: 'san-francisco', line: 'One bridge, four pictures.', steps: [
    { id: 'gold', name: 'The bridge in golden light', line: 'From anywhere.', want: { subject: 'golden-gate', sun: GOLD } },
    { id: 'blue', name: 'The bridge at blue hour', line: 'The sun is 4 to 7 degrees down.', want: { subject: 'golden-gate', sun: BLUE } },
    { id: 'long', name: 'The bridge at 135 mm or longer', line: 'Step back and pull it close.', want: { subject: 'golden-gate', mm: [135, 999], sun: [-7, 15] } },
    { id: 'dawn', name: 'The bridge before breakfast', line: 'Morning light, sun under 10 degrees.', want: { subject: 'golden-gate', half: 'am', sun: [-6, 10] } }] },
  { id: 'dusk', name: 'The city at dusk', region: 'san-francisco', line: 'Skyline work, as the windows come on.', steps: [
    { id: 'pyramid', name: 'Transamerica Pyramid at blue hour', line: 'Twin Peaks and Bernal Heights both see it.', want: { subject: 'transamerica', sun: BLUE } },
    { id: 'sutro', name: 'Sutro Tower at blue hour', line: 'It stands over most of the city.', want: { subject: 'sutro', sun: BLUE } },
    { id: 'tower', name: 'Salesforce Tower in the last sun', line: 'Tall enough to be lit after the streets go dark.', want: { subject: 'salesforce', sun: [-1, 5], half: 'pm' } }] },
  { id: 'valley', name: 'Valley of granite', region: 'yosemite', line: 'Big walls and the last sun.', steps: [
    { id: 'tunnel', name: 'Golden light from Tunnel View', line: 'The classic. Make it yours.', want: { near: [37.71466, -119.67891, 500], sun: [-1, 14] } },
    { id: 'dome', name: 'Half Dome in golden light', line: 'It faces west and holds the light late.', want: { subject: 'half-dome', sun: GOLD, half: 'pm' } },
    { id: 'capitan', name: 'El Capitan', line: 'Any light under 20 degrees.', want: { subject: 'el-capitan', sun: [-4, 20] } },
    { id: 'glow', name: 'Last light on the peaks', line: 'Stand in shadow and shoot what is still lit.', want: { region: 'yosemite', moment: 'alpenglow' } }] },
  { id: 'rim', name: 'Along the rim', region: 'grand-canyon', line: 'Temples of rock at the ends of the day.', steps: [
    { id: 'vishnu', name: 'Vishnu Temple in low sun', line: 'Best from the east end of the rim.', want: { subject: 'vishnu', sun: [-1, 14] } },
    { id: 'zoroaster', name: 'Zoroaster Temple in low sun', line: 'Mather Point looks straight at it.', want: { subject: 'zoroaster', sun: [-1, 14] } },
    { id: 'side', name: 'Side light in the canyon', line: 'Shoot across the sun and watch the depth come.', want: { region: 'grand-canyon', moment: 'side-light' } },
    { id: 'edge', name: 'Sun on the edge at Desert View', line: 'As it goes down.', want: { near: [36.04407, -111.82629, 600], moment: 'sun-edge' } }] },
  { id: 'smoke', name: 'Blue smoke', region: 'great-smokies', line: 'Ridges until they fade out.', steps: [
    { id: 'dome', name: 'Last sun from Kuwohi', line: 'The highest summit in the park.', want: { near: [35.56201, -83.49877, 600], gone: 20, half: 'pm' } },
    { id: 'gap', name: 'Morning at Newfound Gap', line: 'Low sun over the state line.', want: { near: [35.6106, -83.42693, 600], half: 'am', sun: [-6, 12] } },
    { id: 'conte', name: 'Mount Le Conte', line: 'In golden light, from any side.', want: { subject: 'le-conte', sun: [-1, 12] } },
    { id: 'layers', name: 'Layer on layer', line: 'Four ridges, one behind another.', want: { region: 'great-smokies', moment: 'layers' } }] },
  { id: 'early', name: 'The early half', line: 'Most people sleep through it.', steps: [
    { id: 'first', name: 'First sun', line: 'Within five minutes of it reaching you.', want: { moment: 'first-sun' } },
    { id: 'blue', name: 'Blue hour before sunrise', line: 'The sun is 4 to 7 degrees down.', want: { half: 'am', sun: BLUE } },
    { id: 'glow', name: 'A morning keeper', line: 'Score 70 before the sun is 10 degrees up.', want: { half: 'am', sun: [-7, 10], score: 70 } }] },
  { id: 'fifty', name: 'One lens', line: 'Leave it at 50 mm and use your feet.', steps: [
    { id: 'gold', name: 'Golden light at 50 mm', line: 'Anywhere.', want: { mm: [48, 52], sun: GOLD } },
    { id: 'thing', name: 'A subject at 50 mm', line: 'Anything in the field guide.', want: { mm: [48, 52], any: true } },
    { id: 'walk', name: 'Away from the marked spot', line: 'Walk at least 100 yards from the viewpoint, stay on the ground and score 60.', want: { mm: [48, 52], walk: 92, score: 60 } }] },
];

// ---- Daily challenges: one at a place, one of a subject, one about craft. The same three on every device, from the date ----
// Places take their facts from places.json. Subject pairs were checked for a clear view (tests/reach.js): from: a place the subject is seen from
import { PAIRS } from './pairs.js';
// Where the sun stays in view until near sunset (or comes soon after sunrise) in every season: tests/reach.js edges
const OPEN = ['carter-overlook', 'crozet', 'humpback-rocks', 'ravens-roost', 'rockfish-valley', 'stony-man', 'hawk-hill', 'bernal-heights', 'alamo-square', 'lands-end', 'mount-tamalpais', 'muir-beach-overlook', 'chimney-rock', 'grizzly-peak', 'mount-diablo', 'desert-view', 'kuwohi', 'newfound-gap'];
export const CRAFT = [
  { id: 'edge', name: 'Sun on the ridge', line: 'Have the sun in the picture as it touches the hills or the sea.', want: { moment: 'sun-edge' } },
  { id: 'away', name: 'Turn around', line: 'Golden light, with the sun at your back.', want: { into: false, sun: [0, 8] } },
  { id: 'blue', name: 'Blue hour', line: 'Shoot with the sun 4 to 7 degrees down.', want: { moment: 'blue-hour' } },
  { id: 'side', name: 'Side light', line: 'Shoot across a low sun and score 60.', want: { moment: 'side-light', score: 60 } },
  { id: 'layers', name: 'Layer on layer', line: 'Four ridges, one behind another, in low sun.', want: { moment: 'layers' } },
  { id: 'wide', name: 'Go wide', line: 'Score 65 at 20 mm or wider.', want: { mm: [1, 20.5], score: 65 } },
  { id: 'long', name: 'Go long', line: 'Score 65 at 135 mm or longer.', want: { mm: [134.5, 999], score: 65 } },
  { id: 'dawn', name: 'Before breakfast', line: 'Morning light, scored 65 or more.', want: { half: 'am', sun: [-7, 12], score: 65 } },
  { id: 'glow', name: 'Lit from afar', line: 'Stand in shadow and shoot land that is still in the sun.', want: { moment: 'alpenglow' } },
  { id: 'after', name: 'Stay late', line: 'Shoot clouds 5 to 25 minutes after sunset.', want: { moment: 'afterglow', half: 'pm' } },
  { id: 'walk', name: 'Off the marked spot', line: 'Walk 100 yards or more from a viewpoint, stay on the ground and score 60.', want: { walk: 92, score: 60 } },
  { id: 'new', name: 'Somewhere new', line: 'Score 60 at a spot you have not shot before.', want: { fresh: true, score: 60 } },
  { id: 'eighty', name: 'Eighty or better', line: 'Score 80 or more, anywhere.', want: { score: 80 } },
  { id: 'shadow', name: 'Long shadows', line: 'Shoot with a sun under 6 degrees behind you.', want: { moment: 'long-shadow' } },
];
// A steady number from a string
export function seed(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ h >>> 15) >>> 0; }
// Goes through a list in a shuffled order that changes each time round, so nothing comes back before the rest have had a turn
function turn(list, day, salt) {
  const n = Math.floor(Date.parse(day + 'T00:00Z') / 864e5), round = Math.floor(n / list.length), order = list.map((x, i) => [seed(`${salt}${round}-${i}`), x]).sort((a, b) => a[0] - b[0]); return order[n - round * list.length][1];
}
export function daily(day, places, pairs = PAIRS) {
  const out = [], open = OPEN.map(id => places.find(p => p.id === id)).filter(Boolean), p = open.length && turn(open, day, 'place'), am = p && p.best === 'morning', q = pairs.length && turn(pairs, day, 'pair'), c = turn(CRAFT, day, 'craft');
  if (p) out.push({ id: day + ':place', kind: 'place', name: `${am ? 'First' : 'Last'} sun at ${p.name}`, line: `Shoot within 20 minutes of the sun ${am ? 'coming up' : 'going'}.`, place: p, want: { near: [p.lat, p.lon, 700], gone: 20, half: am ? 'am' : 'pm' } });
  if (q) { const [id, from, light] = q, s = SUBJECT[id], f = places.find(x => x.id === from), blue = light === 'blue'; out.push({ id: day + ':subject', kind: 'subject', name: `${s.name} ${blue ? 'at blue hour' : 'in golden light'}`, line: f ? `${f.name} has a clear view of it.` : 'From anywhere with a clear view.', from: f, want: { subject: id, sun: blue ? BLUE : [-1, 10] } }); }
  out.push({ id: day + ':craft', kind: 'craft', name: c.name, line: c.line, want: c.want });
  return out;
}

// ---- Badges. count(p): how far along, from the tally in progress.js ----
const B = (id, name, line, goal, count, art) => ({ id, name, line, goal, count, art });
export const BADGES = [
  B('first', 'Shutter', 'Take your first picture.', 1, p => p.shots, 'camera'),
  B('fifty', 'Contact sheet', 'Take 50 pictures.', 50, p => p.shots, 'camera'),
  B('two-hundred', 'Worn strap', 'Take 200 pictures.', 200, p => p.shots, 'camera'),
  B('keeper', 'Keepers', 'Take ten pictures that score 65 or more.', 10, p => p.over(65), 'frame'),
  B('portfolio', 'Portfolio', 'Take ten pictures that score 87 or more.', 10, p => p.over(87), 'frame'),
  B('cover', 'Cover shot', 'Score 92 or more.', 1, p => p.over(92), 'star'),
  B('dawn', 'Dawn patrol', 'Take ten keepers in the morning.', 10, p => p.dawns, 'rise'),
  B('dusk', 'Last one out', 'Take ten keepers in the evening.', 10, p => p.dusks, 'set'),
  B('blue', 'In the blue', 'Take five pictures in blue hour.', 5, p => p.moment('blue-hour'), 'night'),
  B('edge', 'On the line', 'Catch the sun on the ridge five times.', 5, p => p.moment('sun-edge'), 'set'),
  B('lined', 'Lined up', 'Put a low sun behind three different subjects.', 3, p => p.lined, 'line'),
  B('moments', 'Every light', `Catch all ${MOMENTS.length} moments of light.`, MOMENTS.length, p => p.moments.size, 'star'),
  B('ridge', 'Blue Ridge', 'Photograph five summits in Virginia.', 5, p => p.subjectsIn('virginia'), 'hills'),
  B('city', 'City walker', 'Photograph ten San Francisco subjects.', 10, p => p.subjectsIn('san-francisco'), 'city'),
  B('granite', 'Granite', 'Photograph five Yosemite subjects.', 5, p => p.subjectsIn('yosemite'), 'dome'),
  B('temples', 'Temples', 'Photograph four Grand Canyon subjects.', 4, p => p.subjectsIn('grand-canyon'), 'canyon'),
  B('smokies', 'Smoke', 'Photograph three Smokies summits.', 3, p => p.subjectsIn('great-smokies'), 'hills'),
  B('guide', 'Field guide', `Photograph all ${SUBJECTS.length} subjects.`, SUBJECTS.length, p => p.subjects.size, 'star'),
  B('ten-spots', 'Off the couch', 'Shoot at 10 different viewpoints.', 10, p => p.visited.size, 'pin'),
  B('fifty-spots', 'Whole county', 'Shoot at 50 different viewpoints.', 50, p => p.visited.size, 'pin'),
  B('regions', 'Five regions', 'Shoot in all five regions.', 5, p => p.regions.size, 'pin'),
  B('daily', 'Daily habit', 'Finish 10 daily challenges.', 10, p => p.dailies, 'check'),
  B('clean', 'Clean sweep', 'Finish all three challenges in one day.', 1, p => p.sweeps, 'check'),
  B('assignments', 'On assignment', 'Finish three assignments.', 3, p => p.finished, 'check'),
];
