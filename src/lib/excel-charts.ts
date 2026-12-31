// Real Excel charts. ExcelJS cannot write them, so they are added to the finished file.
import JSZip from 'jszip';

/** The figures sit on the chart's own sheet: names in column A and one series per next column, first row = `row`. Amounts are taka. */
export type ChartSheet = {name: string; kind: 'column' | 'bar' | 'line' | 'pie'; labels: string[]; series: {name: string; color: string; values: number[]}[]};
export const CHART_ROW = 4;
const PIE = ['0EA5E9', 'EF4444', 'F59E0B', '10B981', '6366F1', 'EC4899', '14B8A6', 'A855F7'];

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Excel does not swap in a Bangla font by itself inside charts: without this, names show as boxes.
const FONT = '<a:latin typeface="Nirmala UI"/><a:ea typeface="Nirmala UI"/><a:cs typeface="Nirmala UI"/>';
const fill = (c: string) => `<a:solidFill><a:srgbClr val="${c}"/></a:solidFill>`;

function chartXml(c: ChartSheet) {
  const last = CHART_ROW + c.labels.length - 1, ref = (col: string, a: number, b: number) => esc(`'${c.name.replace(/'/g, "''")}'!$${col}$${a}:$${col}$${b}`), col = (i: number) => String.fromCharCode(66 + i);
  const pts = (v: (string | number)[]) => `<c:ptCount val="${v.length}"/>${v.map((x, i) => `<c:pt idx="${i}"><c:v>${esc(String(x))}</c:v></c:pt>`).join('')}`;
  const series = c.series.map((s, i) => `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>${ref(col(i), CHART_ROW - 1, CHART_ROW - 1)}</c:f><c:strCache>${pts([s.name])}</c:strCache></c:strRef></c:tx>
    ${c.kind === 'pie' ? '' : c.kind === 'line' ? `<c:spPr><a:ln w="28575">${fill(s.color)}</a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr>${fill(s.color)}<a:ln w="9525">${fill(s.color)}</a:ln></c:spPr></c:marker>` : `<c:spPr>${fill(s.color)}</c:spPr><c:invertIfNegative val="0"/>`}
    ${c.kind === 'pie' ? c.labels.map((_, n) => `<c:dPt><c:idx val="${n}"/><c:bubble3D val="0"/><c:spPr>${fill(PIE[n % PIE.length])}</c:spPr></c:dPt>`).join('') : ''}
    ${c.kind === 'pie' ? `<c:dLbls>${s.values.map((v, n) => (v < s.values.reduce((a, b) => a + b, 0) * 0.03 ? `<c:dLbl><c:idx val="${n}"/><c:delete val="1"/></c:dLbl>` : '')).join('')}<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="1"/></c:dLbls>` : ''}
    <c:cat><c:strRef><c:f>${ref('A', CHART_ROW, last)}</c:f><c:strCache>${pts(c.labels)}</c:strCache></c:strRef></c:cat>
    <c:val><c:numRef><c:f>${ref(col(i), CHART_ROW, last)}</c:f><c:numCache><c:formatCode>#,##0</c:formatCode>${pts(s.values)}</c:numCache></c:numRef></c:val>${c.kind === 'line' ? '<c:smooth val="0"/>' : ''}</c:ser>`).join('');
  const axes = '<c:axId val="111"/><c:axId val="222"/>', side = c.kind === 'bar';
  const plot = c.kind === 'pie' ? `<c:pieChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/></c:pieChart>`
    : (c.kind === 'line' ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/>${axes}</c:lineChart>`
      : `<c:barChart><c:barDir val="${side ? 'bar' : 'col'}"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series}<c:gapWidth val="60"/>${axes}</c:barChart>`)
    // Names on a sideways chart run from the top, like the table beside it.
    + `<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="${side ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${side ? 'l' : 'b'}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>
      <c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${side ? 'b' : 'l'}"/><c:majorGridlines><c:spPr><a:ln w="6350">${fill('E2E8F0')}</a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="111"/><c:crosses val="${side ? 'max' : 'autoZero'}"/><c:crossBetween val="between"/></c:valAx>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:p><a:r><a:rPr lang="bn-BD" sz="1400" b="1">${FONT}</a:rPr><a:t>${esc(c.name)} (৳)</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}</c:plotArea>${c.series.length > 1 || c.kind === 'pie' ? `<c:legend><c:legendPos val="${c.kind === 'pie' ? 'r' : 'b'}"/><c:overlay val="0"/></c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1000">${FONT}</a:defRPr></a:pPr><a:endParaRPr lang="bn-BD"/></a:p></c:txPr></c:chartSpace>`;
}

const drawingXml = (n: number, from: number) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:twoCellAnchor><xdr:from><xdr:col>${from}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${from + 11}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>25</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Chart ${n}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`;
const rels = (type: string, target: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/></Relationships>`;

/** Puts each chart on the sheet that carries its name. A chart without figures is left out. */
export async function addCharts(file: Uint8Array, charts: ChartSheet[]): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(file), text = (p: string) => zip.file(p)!.async('string');
  const book = await text('xl/workbook.xml'), links = await text('xl/_rels/workbook.xml.rels');
  let types = await text('[Content_Types].xml'), n = 0;
  for (const c of charts.filter(x => x.labels.length)) {
    const tag = [...book.matchAll(/<sheet [^>]*>/g)].find(m => m[0].includes(`name="${esc(c.name)}"`))?.[0], id = tag && /r:id="([^"]+)"/.exec(tag)?.[1];
    const target = id && [...links.matchAll(/<Relationship [^>]*>/g)].find(m => m[0].includes(`Id="${id}"`))?.[0].match(/Target="([^"]+)"/)?.[1];
    if (!target) throw Error(`chart sheet missing: ${c.name}`);
    const path = `xl/${target.replace(/^\/?(xl\/)?/, '')}`, sheet = await text(path), file = path.split('/').pop()!;
    n++;
    zip.file(path, sheet.replace('</worksheet>', '<drawing xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId1"/></worksheet>'));
    zip.file(`xl/worksheets/_rels/${file}.rels`, rels('drawing', `../drawings/chartDrawing${n}.xml`));
    zip.file(`xl/drawings/chartDrawing${n}.xml`, drawingXml(n, c.series.length + 2));
    zip.file(`xl/drawings/_rels/chartDrawing${n}.xml.rels`, rels('chart', `../charts/chart${n}.xml`));
    zip.file(`xl/charts/chart${n}.xml`, chartXml(c));
    types = types.replace('</Types>', `<Override PartName="/xl/drawings/chartDrawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`);
  }
  zip.file('[Content_Types].xml', types);
  return zip.generateAsync({type: 'uint8array', compression: 'DEFLATE'});
}
