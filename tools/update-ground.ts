import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {constants, gunzipSync, gzipSync} from 'node:zlib';
import {fetchText, OUTPUT_DIR, XML_TOKEN, type Point} from './update-ao-data';

const FREE = 1;
const VARIABLE_PLACE = 2;
const CAMP = 3;

const METERS_KEPT_FROM_A_CAMP = 3;
const ZONES_AT_ONCE = 8;
const OPEN_WORLD = /^(OPENPVP_|SAFEAREA(?!_TUTORIAL))/;
const LOOK_OF_TIER: Record<number, string> = {3: 'GREEN', 4: 'GREEN', 5: 'RED', 6: 'RED', 7: 'DEAD', 8: 'DEAD'};
const LOOK_WITHOUT_ITS_OWN = 'GREEN';

interface Element {
    tag: string;
    attrs: Record<string, string>;
    children: Element[];
}

interface Bounds {
    min: Point;
    max: Point;
}

interface Place {
    at: Point;
    turn: number;
}

interface PlacedTile {
    piece: Element;
    tile?: Element;
    place: Place;
}

interface World {
    tiles: Map<string, Element>;
    walls: Map<string, number[]>;
    sizes: Map<string, Bounds>;
    floodPoints: Map<string, Point[]>;
    aggro: Map<string, number>;
}

interface Camp {
    at: Point;
    radius: number;
}

interface Layout {
    width: number;
    walls: Uint8Array;
    hasFloor: Uint8Array;
    starts: number[];
    variablePlaces: Bounds[];
    camps: Camp[];
}

interface Mob {
    u: string;
    aggro?: number;
}

interface Zone {
    type: string;
    tier: number;
    file: string;
    bounds: Bounds;
    links?: unknown[];
}

export function xmlTree(xml: string): Element {
    const top: Element = {tag: '', attrs: {}, children: []};
    const open = [top];
    for (const [, closing, tag, text] of xml.matchAll(XML_TOKEN)) {
        if (!tag) continue;
        if (closing) {
            open.pop();
            continue;
        }
        const attrs = Object.fromEntries([...text.matchAll(/([\w:]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]));
        const element = {tag, attrs, children: []};
        open.at(-1)!.children.push(element);
        if (!text.endsWith('/')) open.push(element);
    }
    if (open.length !== 1) throw new Error('the XML file is cut short');
    return top.children[0];
}

const child = (element?: Element, tag?: string) => element?.children.find(inside => inside.tag === tag);
const numbers = (text: string) => text.split(' ').map(Number);
const pointOf = (text: string) => numbers(text) as Point;

function floorOf(pos: string): Point {
    const [x, , y] = numbers(pos);
    return [x, y];
}

function wallsOf(collision: Buffer): number[] {
    return [...Array(collision.length / 2).keys()].filter(cell => collision[2 * cell + 1] & 1);
}

export function readWorld(tilesXml: string, mapsXml: string, spawnsXml: string, mobs: Mob[]): World {
    const tiles = xmlTree(tilesXml).children;
    const collisions = tiles.find(({tag}) => tag === 'collisions')!.children;
    const maps = xmlTree(mapsXml);
    const templates = (list: string) => child(maps, list)!.children.map(({attrs}) => attrs);
    const aggro = new Map(mobs.map(({u, aggro}) => [u, aggro ?? 0]));
    for (const {attrs, children} of xmlTree(spawnsXml).children) {
        const group = children.flatMap(({children}) => children).map(mob => aggro.get(mob.attrs.name) ?? 0);
        aggro.set(attrs.name, Math.max(0, ...group));
    }
    return {
        tiles: new Map(tiles.map(tile => [tile.attrs.name, tile])),
        walls: new Map(collisions.map(({attrs}) => [attrs.id, wallsOf(Buffer.from(attrs.value, 'base64'))])),
        sizes: new Map(templates('texturesgenerated').map(({name, vMin, vMax}) => [name, {min: pointOf(vMin ?? '0 0'), max: pointOf(vMax ?? '0 0')}])),
        floodPoints: new Map(templates('floodfillpositions').map(({name, pos}) => [name, (pos ?? '').split(';').filter(Boolean).map(pointOf)])),
        aggro,
    };
}

function movedTo({at, turn}: Place): (point: Point) => Point {
    const angle = turn * Math.PI / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return ([x, y]) => [at[0] + x * cos + y * sin, at[1] + y * cos - x * sin];
}

function placeOf({attrs}: Element, from: Place): Place {
    const turn = Number(attrs.roty ?? attrs.rot?.split(' ')[1] ?? 0);
    return {at: movedTo(from)(floorOf(attrs.pos)), turn: from.turn + turn};
}

function fortressWall(piece: Element, tile?: Element): string | undefined {
    const tier = child(piece, 'fortificationtileswitch')?.attrs.initialtier;
    const standing = child(child(tile, 'fortificationtileswitch'), 'ACTIVE');
    return child(child(standing, tier), 'tile')?.attrs.name;
}

function* placedTiles(pieces: Element[], layers: string[], from: Place, tiles: World['tiles']): Generator<PlacedTile> {
    for (const piece of pieces) {
        const {tag, attrs, children} = piece;
        if (tag === 'criticalscenemembers') continue;
        if (tag === 'layer' && !layers.includes(attrs.id)) continue;
        if (tag === 'compoundtile') {
            const group = tiles.get(attrs.name)?.children ?? [];
            yield* placedTiles(group, (attrs.activelayers ?? '').split(' '), placeOf(piece, from), tiles);
        } else if (tag === 'tile' || tag === 'criticaltile') {
            const tile = tiles.get(attrs.name);
            const place = placeOf(piece, from);
            yield {piece, tile, place};
            const wall = fortressWall(piece, tile);
            if (wall) yield {piece, tile: tiles.get(wall), place};
        } else {
            yield* placedTiles(children, layers, from, tiles);
        }
    }
}

function cellsOf({attrs}: Element, {at, turn}: Place): (cell: number) => Point {
    const [left, bottom] = pointOf(attrs.offset);
    const width = Number(attrs.width);
    const toZone = movedTo({at, turn: Math.round(turn / 90) * 90});
    return cell => toZone([left + cell % width + 0.5, bottom + Math.floor(cell / width) + 0.5]);
}

function radiusOfAttack({piece, tile}: PlacedTile, aggro: World['aggro']): number {
    const spawns = [piece, tile].flatMap(element => element?.children ?? []).filter(({tag}) => tag === 'mobspawnpoint');
    return Math.max(0, ...spawns.flatMap(({attrs}) => [attrs.mobname, attrs.spawnbehavior]).map(name => aggro.get(name) ?? 0));
}

function piecesOf(isIn: (cell: number) => boolean, starts: Iterable<number>, width: number, count: number): number[][] {
    const seen = new Uint8Array(count);
    const pieces: number[][] = [];
    for (const start of starts) {
        if (seen[start] || !isIn(start)) continue;
        seen[start] = 1;
        const piece = [start];
        for (const cell of piece) {
            for (const next of besides(cell, width, count)) {
                if (seen[next] || !isIn(next)) continue;
                seen[next] = 1;
                piece.push(next);
            }
        }
        pieces.push(piece);
    }
    return pieces;
}

function besides(cell: number, width: number, count: number): number[] {
    const next: number[] = [];
    if (cell % width > 0) next.push(cell - 1);
    if (cell % width < width - 1) next.push(cell + 1);
    if (cell >= width) next.push(cell - width);
    if (cell + width < count) next.push(cell + width);
    return next;
}

function reached(hasFloor: Uint8Array, walls: Uint8Array, starts: number[], width: number): Uint8Array {
    const count = walls.length;
    const isOpen = (cell: number) => hasFloor[cell] === 1 && walls[cell] === 0;
    const isSquare = (corner: number) => corner % width < width - 1 && corner + width < count
        && isOpen(corner) && isOpen(corner + 1) && isOpen(corner + width) && isOpen(corner + width + 1);
    const cellsOfSquare = (corner: number) => [corner, corner + 1, corner + width, corner + width + 1];
    const inASquare = new Uint8Array(count);
    for (let corner = 0; corner < count; corner++) {
        if (isSquare(corner)) for (const cell of cellsOfSquare(corner)) inASquare[cell] = 1;
    }

    const corners = starts.flatMap(start => [-2, -1, 0, 1, 2].flatMap(y => [-2, -1, 0, 1, 2].map(x => start + y * width + x)));
    const fromStarts = piecesOf(isSquare, corners.filter(corner => corner >= 0), width, count);
    const everywhere = fromStarts.length ? fromStarts : piecesOf(isSquare, walls.keys(), width, count);
    const widest = everywhere.reduce((a, b) => a.length >= b.length ? a : b);
    const cells = new Uint8Array(count);
    for (const corner of widest) {
        for (const cell of cellsOfSquare(corner)) cells[cell] = FREE;
    }

    const isNarrow = (cell: number) => isOpen(cell) && inASquare[cell] === 0;
    const isBesideFree = (cell: number) => besides(cell, width, count).some(next => cells[next] === FREE);
    const narrow = [...cells.keys()].filter(cell => isNarrow(cell) && isBesideFree(cell));
    for (const piece of piecesOf(isNarrow, narrow, width, count)) {
        for (const cell of piece) cells[cell] = FREE;
    }
    return cells;
}

function readLayout({min, max}: Bounds, layout: Element, templates: Map<string, Element>, world: World): Layout {
    const width = max[0] - min[0];
    const walls = new Uint8Array(width * width);
    const hasFloor = new Uint8Array(width * width);
    const starts: number[] = [];
    const variablePlaces: Bounds[] = [];
    const camps: Camp[] = [];
    const cellAt = ([x, y]: Point) => {
        const column = Math.floor(x);
        const row = Math.floor(y);
        return column >= 0 && row >= 0 && column < width && row < width ? row * width + column : -1;
    };
    const cover = (cells: Uint8Array, indexes: Iterable<number>, placeOfCell: (cell: number) => Point) => {
        for (const index of indexes) {
            const cell = cellAt(placeOfCell(index));
            if (cell >= 0) cells[cell] = 1;
        }
    };

    for (const {tag, attrs, children} of layout.children) {
        if (tag !== 'templateinstance') continue;
        const [x, y] = floorOf(attrs.pos);
        const place = {at: [x - min[0], y - min[1]] as Point, turn: Number(attrs.rot ?? 0)};
        const layers = children.map(({attrs}) => attrs.id);
        const isVariable = attrs.dyn === 'true';
        for (const placed of placedTiles(templates.get(attrs.ref)!.children, layers, place, world.tiles)) {
            const {tile} = placed;
            const radius = isVariable ? 0 : radiusOfAttack(placed, world.aggro);
            if (radius) camps.push({at: placed.place.at, radius: radius + METERS_KEPT_FROM_A_CAMP});
            if (!tile?.attrs.width) continue;
            const count = Number(tile.attrs.width) * Number(tile.attrs.height);
            const blocked = world.walls.get(tile.attrs.collision) ?? [];
            const opens = child(tile, 'castlegate') && blocked.length === count;
            const placeOfCell = cellsOf(tile, placed.place);
            if (tile.attrs.type === 'Ground') cover(hasFloor, Array(count).keys(), placeOfCell);
            if (!opens) cover(walls, blocked, placeOfCell);
        }
        const toZone = movedTo(place);
        const startCells = (world.floodPoints.get(attrs.ref) ?? []).map(point => cellAt(toZone(point)));
        starts.push(...startCells.filter(cell => cell >= 0));
        const size = world.sizes.get(attrs.ref);
        if (isVariable && size) {
            const [a, b] = [toZone(size.min), toZone(size.max)];
            variablePlaces.push({min: [Math.min(a[0], b[0]), Math.min(a[1], b[1])], max: [Math.max(a[0], b[0]), Math.max(a[1], b[1])]});
        }
    }
    return {width, walls, hasFloor, starts, variablePlaces, camps};
}

function mark(cells: Uint8Array, width: number, kind: number, {min, max}: Bounds, isMarked: (x: number, y: number) => boolean) {
    for (let row = Math.max(0, Math.floor(min[1])); row < Math.min(width, max[1]); row++) {
        for (let column = Math.max(0, Math.floor(min[0])); column < Math.min(width, max[0]); column++) {
            const cell = row * width + column;
            if (cells[cell] === FREE && isMarked(column + 0.5, row + 0.5)) cells[cell] = kind;
        }
    }
}

export function groundOfZone(bounds: Bounds, layout: Element, templates: Map<string, Element>, world: World): Uint8Array {
    const {width, walls, hasFloor, starts, variablePlaces, camps} = readLayout(bounds, layout, templates, world);
    const cells = reached(hasFloor, walls, starts, width);
    for (const {min, max} of variablePlaces) {
        mark(cells, width, VARIABLE_PLACE, {min, max}, (x, y) => x > min[0] && y > min[1] && x < max[0] && y < max[1]);
    }
    for (const {at: [left, bottom], radius} of camps) {
        const around: Bounds = {min: [left - radius, bottom - radius], max: [left + radius, bottom + radius]};
        mark(cells, width, CAMP, around, (x, y) => Math.hypot(x - left, y - bottom) <= radius);
    }
    return cells;
}

function saveGround(file: string, cells: Uint8Array): 'new' | 'changed' | 'same' {
    const before = fs.existsSync(file) && gunzipSync(fs.readFileSync(file), {finishFlush: constants.Z_SYNC_FLUSH});
    if (before && before.equals(cells)) return 'same';
    fs.writeFileSync(file, gzipSync(cells, {level: 9}));
    return before ? 'changed' : 'new';
}

export async function updateGround(zones: Record<string, Zone>, mobs: Mob[], folder: string, read: (file: string) => Promise<string>) {
    const done: Record<'new' | 'changed' | 'same' | 'gone' | 'failed', string[]> = {new: [], changed: [], same: [], gone: [], failed: []};
    const world = readWorld(await read('cluster/tiles.xml'), await read('minimapgendata.xml'), await read('randomspawnbehaviors.xml'), mobs);
    const templates = new Map<string, Promise<Element>>();
    const readTemplate = async (look: string, ref: string) => {
        const xml = await read(`templates/${look}/${ref}.template.xml`).catch(error => {
            if (!error.message.includes('404')) throw error;
            return read(`templates/${LOOK_WITHOUT_ITS_OWN}/${ref}.template.xml`);
        });
        return xmlTree(xml);
    };
    const templateOf = (look: string, ref: string) => {
        const name = `${look}/${ref}`;
        if (!templates.has(name)) templates.set(name, readTemplate(look, ref));
        return templates.get(name)!;
    };

    const withGround = Object.values(zones).filter(({type, links}) => type.startsWith('PASSAGE_') || (links && OPEN_WORLD.test(type)));
    const byName = new Map(withGround.map(zone => [zone.file.split('_')[0], zone]));
    const left = byName.entries();
    const work = async () => {
        for (const [name, {file, tier, bounds}] of left) {
            try {
                const layout = xmlTree(await read(`cluster/${file}.cluster.xml`));
                const refs = layout.children.filter(({tag}) => tag === 'templateinstance').map(({attrs}) => attrs.ref);
                const trees = await Promise.all(refs.map(async ref => [ref, await templateOf(LOOK_OF_TIER[tier], ref)] as const));
                const cells = groundOfZone(bounds, layout, new Map(trees), world);
                const change = saveGround(path.join(folder, `${name}.bin.gz`), cells);
                done[change].push(name);
            } catch (error) {
                console.error(`❌ ${name}: ${error}`);
                done.failed.push(name);
            }
        }
    };
    await Promise.all(Array.from({length: ZONES_AT_ONCE}, work));

    for (const file of fs.readdirSync(folder)) {
        const name = file.replace('.bin.gz', '');
        if (byName.has(name)) continue;
        fs.rmSync(path.join(folder, file));
        done.gone.push(name);
    }
    for (const names of Object.values(done)) names.sort();
    return done;
}

async function main() {
    const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(OUTPUT_DIR, file), 'utf-8'));
    const done = await updateGround(readJson('zones.json'), readJson('mobs.min.json'), path.join(OUTPUT_DIR, 'ground'), fetchText);
    console.log(`\n🗺️ Ground of the zones: ${done.same.length} same, ${done.changed.length} changed, ${done.new.length} new, ${done.gone.length} gone, ${done.failed.length} failed`);
    for (const kind of ['changed', 'new', 'gone', 'failed'] as const) {
        if (done[kind].length) console.log(`   ${kind}: ${done[kind].join(' ')}`);
    }
    process.exit(done.failed.length ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main();
