import SwaggerParser from '@apidevtools/swagger-parser';
import { fileURLToPath } from 'node:url';

const documentPath = fileURLToPath(new URL('../docs/openapi.json', import.meta.url));
await SwaggerParser.validate(documentPath);
console.log('OpenAPI document and references are valid.');
