import { PDFDocument, StandardFonts, rgb, type PDFImage } from 'pdf-lib';

// Lay out the already-filtered preview in A4 points, independent of screen width.
export async function ledgerPdf(sheet: HTMLElement, filename: string, signal: AbortSignal) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(filename);
  pdf.setCreator('Udhaar Khata · autocept.dev');
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const text = (selector: string) => sheet.querySelector(selector)?.textContent?.trim() ?? '';
  const logo = sheet.querySelector<HTMLImageElement>('.ledger-logo')!;
  const qr = sheet.querySelector<HTMLImageElement>('.doc-code img');
  await Promise.all([logo.decode(), qr?.decode(), document.fonts.ready]);
  signal.throwIfAborted();
  const emblem = await pdf.embedPng(await (await fetch(logo.src)).arrayBuffer());
  const ink = '#193237', green = '#08665c', muted = '#50676c';
  const color = (hex:string) => rgb(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255) as [number,number,number]);
  const H = 842, end = 559;
  let page = pdf.addPage([595,H]);
  let y = 36;
  const rect = (x:number,top:number,width:number,height:number,fill:string) =>
    page.drawRectangle({x,y:H-top-height,width,height,color:color(fill)});

  // Let the browser shape Indic scripts. Keep Latin text and amounts selectable.
  const glyphs = new Map<string, PDFImage>();
  const family = '"Noto Sans Gujarati","Noto Sans Devanagari","Noto Sans",sans-serif';
  async function line(value:string,x:number,top:number,width:number,size=10,strong=false,fill=ink,right=false) {
    const str = value.replace(/\s+/g,' ').trim();
    if (!str) return;
    const font = strong ? bold : normal;
    const amount = /^(-?)₹([\d,.]+)$/.exec(str);
    if (amount) {
      const digits = amount[2];
      const sign = amount[1] + '₹';
      const scale = Math.min(size, width/(font.widthOfTextAtSize(digits,1)+1.2));
      const symbolWidth = scale * (amount[1] ? 1.05 : .68);
      const left = right ? x+width-font.widthOfTextAtSize(digits,scale)-symbolWidth : x;
      await line(sign,left,top,symbolWidth,scale,strong,fill);
      await line(digits,left+symbolWidth,top,width-symbolWidth,scale,strong,fill);
      return;
    }
    if (/^[\x20-\x7e·–—’]+$/.test(str)) {
      const pt = Math.min(size,width/font.widthOfTextAtSize(str,1));
      page.drawText(str,{font,size:pt,x:right?x+width-font.widthOfTextAtSize(str,pt):x,y:H-top-size,color:color(fill)});
      return;
    }
    const key = [size,strong,fill,str].join('|');
    let img = glyphs.get(key);
    if (!img) {
      const style = (strong?'700 ':'400 ') + (size*4)+'px '+family;
      ctx.font=style;
      canvas.width=Math.ceil(ctx.measureText(str).width)+6;
      canvas.height=Math.ceil(size*6.4);
      ctx.font=style;
      ctx.fillStyle=fill;
      ctx.fillText(str,2,size*4.4);
      img=await pdf.embedPng(canvas.toDataURL());
      glyphs.set(key,img);
    }
    const w=Math.min(width,img.width/4), h=w*img.height/img.width;
    page.drawImage(img,{x:right?x+width-w:x,y:H-top-size-h*.31,width:w,height:h});
  }
  function wrap(value:string,width:number,size:number) {
    ctx.font=size+'px '+family;
    const lines:string[]=[];
    for(const paragraph of value.split(/\r?\n/)) {
      let current='';
      for (const word of paragraph.split(/\s+/)) {
        if(current && ctx.measureText(current+' '+word).width>width) {
          lines.push(current);
          current='';
        }
        if(ctx.measureText(word).width>width) {
          for(const part of Array.from(word)) {
            if(ctx.measureText(current+part).width>width) {lines.push(current);current='';}
            current+=part;
          }
        } else current+=(current?' ':'')+word;
      }
      lines.push(current);
    }
    return lines;
  }
  async function header() {
    signal.throwIfAborted();
    page.drawImage(emblem,{x:36,y:H-64,width:32,height:32});
    await line(text('h1'),78,31,283,16,true,green);
    await line(text('header p'),78,52,283,9,false,muted);
    await line(text('.doc-who strong'),365,33,194,13,true,green,true);
    await line(text('.doc-who div:last-child p'),362,52,197,9,false,muted,true);
    rect(36,77,523,2,green);
    await line(text('h2'),36,90,360,13,true);
    await line(text('.doc-who div:first-child p'),405,91,154,10,false,muted,true);
    y=120;
  }
  await header();
  const totals=Array.from(sheet.querySelectorAll('.doc-totals>div'));
  const col=523/totals.length;
  for(const [i,item] of totals.entries()){
    const x=36+i*col;
    rect(x,y,col,54,i===totals.length-1?'#def3ec':'#f1f6f6');
    await line(item.firstChild?.textContent??'',x+9,y+8,col-18,9,false,muted);
    await line(item.querySelector('b')!.textContent!,x+9,y+26,col-18,13,true,green);
  }
  y+=74;
  const columns=[[44,191],[245,88],[343,92],[445,106]];
  async function labels(){
    rect(36,y,523,26,green);
    for(const [i,th] of Array.from(sheet.querySelectorAll('th')).entries()){
      await line(th.textContent!,columns[i][0],y+7,columns[i][1],10,true,'#ffffff',i>0);
    }
    y+=26;
  }
  async function next(table=false){
    page=pdf.addPage([595,H]);
    await header();
    if(table) await labels();
  }
  if(sheet.querySelector('table')) {
    await labels();
    for(const [index,row] of Array.from(sheet.querySelectorAll<HTMLTableRowElement>('tbody tr')).entries()) {
      signal.throwIfAborted();
      const cells=row.cells;
      const note=cells[0].querySelector('small')?.textContent;
      const notes=note?wrap(note,188,9):[];
      if(y+Math.min(28+14*notes.length,660)>786) await next(true);
      if(index%2) rect(36,y,523,26,'#f4f9f8');
      for(const [i,cell] of Array.from(cells).entries()) {
        await line(cell.firstChild?.textContent??'',columns[i][0],y+7,columns[i][1],10,i===3,[ink,'#a33e14',green,ink][i],i>0);
      }
      y+=24;
      for(const noteLine of notes){
        if(y+16>786) await next(true);
        await line(noteLine,44,y,190,9,false,muted);
        y+=14;
      }
      rect(36,y+2,523,.6,'#dfe9e7');
      y+=4;
    }
    await line(text('.doc-paper > p'),36,y+5,523);
    y+=24;
    if(y+(qr?125:52)>786) await next();
    rect(36,y,523,1.5,green);
    if(qr){
      const image=qr.src.startsWith('data:image/jpeg')?await pdf.embedJpg(qr.src):await pdf.embedPng(qr.src);
      const dim=image.scaleToFit(108,108);
      page.drawImage(image,{x:36,y:H-y-120,...dim});
      await line(text('.doc-code strong'),152,y+30,200,11,true,green);
      await line(text('.doc-code p'),152,y+51,200);
      await line(text('.doc-code p:last-child'),152,y+68,200,9,false,muted);
    }
    await line(sheet.querySelector('.doc-end')!.firstChild!.textContent!,359,y+14,200,10,false,muted,true);
    await line(text('.doc-end b'),359,y+31,200,18,true,green,true);
  } else {
    await line(text('.doc-record strong'),36,y,523,16,true,green);
    y+=32;
    for(const part of wrap(text('.doc-record p'),510,11)){
      if(y+18>786) await next();
      await line(part,36,y,523,11);
      y+=18;
    }
    if(y+22>786) await next();
    await line(text('.doc-record small'),36,y+6,523,9,false,muted);
  }
  const pages=pdf.getPages();
  for(const [i,p] of pages.entries()){
    page=p;
    rect(36,799,523,.6,'#cbdedb');
    await line(text('.operator-credit'),36,807,435,9,false,muted);
    await line((i+1)+' / '+pages.length,480,807,end-480,9,true,green,true);
  }
  signal.throwIfAborted();
  return new File([new Uint8Array(await pdf.save())],filename,{type:'application/pdf'});
}
