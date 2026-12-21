const {Client}=require("pg");const fs=require("fs");
const url=fs.readFileSync(".env.local","utf8").match(/^DATABASE_URL=["']?([^"'\n]+)/m)[1];
(async()=>{const c=new Client({connectionString:url});await c.connect();
const r=await c.query("select id, created_at from drizzle.__drizzle_migrations order by id desc limit 6");
console.log(r.rows.map(x=>x.id+":"+x.created_at).join(" "));
const t=await c.query("select table_name from information_schema.tables where table_schema='public' and table_name in ('payments','blog_posts','phone_campaigns','client_groups')");
console.log(t.rows.map(x=>x.table_name));await c.end();})();
