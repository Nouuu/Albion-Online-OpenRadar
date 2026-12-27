import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';
import {buildSettingRows} from '../utils/SettingRows.js';

const templatesDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'internal', 'templates');
const pagesDir = join(templatesDir, 'pages');

export const pageNames = () => readdirSync(pagesDir).map(file => file.replace('.gohtml', ''));
export const templateOf = name => readFileSync(join(pagesDir, `${name}.gohtml`), 'utf8');
export const layoutOf = name => readFileSync(join(templatesDir, 'layouts', `${name}.gohtml`), 'utf8');
export const textOf = el => el.textContent.replace(/\s+/g, ' ').trim();

export function mountPage(name, {host = true} = {}) {
    const lines = templateOf(name).split(/\r?\n/);
    const start = lines.findIndex(line => line.trim() === `{{define "pages/${name}"}}`);
    const end = lines.findIndex((line, index) => index > start && line.trim() === '{{end}}');
    if (start < 0 || end < 0) throw new Error(`No pages/${name} define in ${name}.gohtml`);

    const body = lines.slice(start + 1, end).join('\n')
        .replace(/\{\{if not \.IsHost}}([\s\S]*?)\{\{end}}/g, host ? '' : '$1')
        .replace(/\{\{\.IsHost}}/g, String(host));
    if (body.includes('{{')) throw new Error(`pages/${name} still holds a template action`);

    document.body.innerHTML = `<main id="page-content" data-page="${name}">${body}</main>`;
    const root = document.getElementById('page-content');
    buildSettingRows(root);
    return root;
}
