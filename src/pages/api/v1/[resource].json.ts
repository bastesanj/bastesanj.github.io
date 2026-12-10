import type { APIRoute, GetStaticPaths } from 'astro';
import schema from '../../../../data/catalog.schema.json';
import { history, lastUpdated, metadata, operatorIds, packages, programs, statistics } from '../../../lib/data';

export const getStaticPaths: GetStaticPaths = () => {
  const endpoints = {
    packages: { packages },
    ...Object.fromEntries(operatorIds.map(operator => [operator, {
      operator, metadata: metadata[operator],
      packages: packages.filter(item => item.operator === operator),
      programs: programs.filter(item => item.operator === operator),
    }])),
    statistics: { method: 'active public regular packages, full-day unrestricted quota, tax included', operators: statistics },
    history: { history },
    metadata: { lastUpdated: lastUpdated ?? null, operators: metadata, programs, currency: 'IRT', megabytesPerGigabyte: 1024 },
  };
  return [
    ...Object.entries(endpoints).map(([resource, data]) => ({ params: { resource }, props: { payload: { version: 1, ...data } } })),
    { params: { resource: 'catalog.schema' }, props: { payload: schema } },
  ];
};

export const GET: APIRoute = ({ props }) => new Response(JSON.stringify(props.payload), {
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
});
