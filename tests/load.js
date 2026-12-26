import { readFileSync } from 'node:fs';
import { parseCsv, toCompanies } from '../public/js/data.js';
import { createSearch } from '../public/js/search.js';

const csv = readFileSync(new URL('../public/data/companies.csv', import.meta.url), 'utf8');
export const companies = toCompanies(parseCsv(csv));
export const engine = createSearch(companies);
export const names = (query) => engine.search(query).hits.map((hit) => hit.company.name);
