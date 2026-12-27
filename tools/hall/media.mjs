// Run from the Hugo repository. FFmpeg creates local web copies only.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const [models, app] = process.argv.slice(2)
if (!models || !app) throw Error('Usage: node tools/hall/media.mjs <3Dmodels> <Mytime>')
const car = 'static/models/hall/apollo', article = 'content/post/mytime-dev-process'
for (const path of [car, article]) mkdirSync(path, {recursive:true})
const encode = (...args) => execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{stdio:'inherit'})
function webp(source, filter, dest, quality, time) {
  encode(...(time ? ['-ss',String(time)] : []), '-i',source,'-an','-frames:v','1','-vf',filter,
    '-c:v','libwebp','-quality',String(quality),'-compression_level','5',dest+'.webp')
}
for (const [clip,time,out] of [['03_ctdp_start',23,'cover'],['04_ctdp_court',13.7,'court'],
  ['05_rsip_tree',6,'tree'],['07_deck_review_theme',2.4,'library']]) {
  webp(join(app,'promo-video/clips/clip_'+clip+'.mp4'),'crop=1600:900:0:0',join(article,out),91,time)
}
for (const name of ['01_Front_Hero','02_Rear_Hero','03_Side_Profile','04_Front_Detail','05_Rear_Detail','06_Side_Section']) {
  webp(join(models,'apollo_ie_rebuilt/renders/'+name+'.png'),'scale=2048:-2:flags=lanczos',join(car,name.slice(0,2)),93)
}
encode('-i',join(models,'apollo_ie_film_30s/final/ApolloIE_GoldenDragon_30s_2K60.mp4'),'-an','-vf',
  'fps=30,scale=1920:-2:flags=lanczos','-c:v','libx264','-pix_fmt','yuv420p','-threads','4','-crf','20',
  '-preset','medium','-movflags','+faststart',join(car,'film.mp4'))
