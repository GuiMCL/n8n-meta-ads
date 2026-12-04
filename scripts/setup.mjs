import {readFile,writeFile} from 'node:fs/promises';
const dest=new URL('../.env',import.meta.url);
try{await readFile(dest);console.log('.env existente preservado.');}catch(e){if(e.code!=='ENOENT')throw e;await writeFile(dest,await readFile(new URL('../.env.example',import.meta.url)),{flag:'wx',mode:0o600});console.log('.env opcional criado. O administrador e os segredos internos são configurados pela aplicação.');}
