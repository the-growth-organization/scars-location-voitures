const {Client}=require("pg");const fs=require("fs");
const url=fs.readFileSync(".env.local","utf8").match(/^DATABASE_URL_UNPOOLED=["']?([^"'\n]+)/m)?.[1]||fs.readFileSync(".env.local","utf8").match(/^DATABASE_URL=["']?([^"'\n]+)/m)[1];
(async()=>{const {drizzle}=await import("drizzle-orm/node-postgres");const {migrate}=await import("drizzle-orm/node-postgres/migrator");
const c=new Client({connectionString:url});await c.connect();
try{await migrate(drizzle(c),{migrationsFolder:"drizzle"});console.log("ok")}catch(e){console.log("ERR",e.message,e.cause?.message)}await c.end();})();
