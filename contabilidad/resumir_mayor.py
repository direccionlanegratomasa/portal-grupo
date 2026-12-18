import openpyxl,collections,datetime,json,re,sys
def n(x):
    if x in (None,''): return 0.0
    if isinstance(x,(int,float)): return float(x)
    s=str(x); s=s.replace('.','').replace(',','.') if ',' in s else s
    try: return float(s)
    except: return 0.0
def leer(path):
    ws=openpyxl.load_workbook(path,data_only=True).active
    cta=None; tot=collections.defaultdict(lambda: collections.defaultdict(float)); names={}; last=None
    for r in ws.iter_rows(values_only=True):
        a=r[0]
        if isinstance(a,str) and a.startswith('Cuenta:'): cta=a.split(':')[1].strip(); names[cta]=str(r[3] or '').strip(); continue
        if cta and a:
            d=a if isinstance(a,datetime.datetime) else None
            if not d:
                try: d=datetime.datetime.strptime(str(a).strip(),'%d/%m/%Y')
                except: continue
            tot[cta]['%d-%02d'%(d.year,d.month)]+=n(r[3])-n(r[4]); last=max(last or d,d)
    return tot,names,last
def tit(s): return s[:1].upper()+s[1:].lower()
def clase(c,nm):
    u=nm.upper()
    if re.search(r'GLAMOUR|PROBIGASA',u): return ('anticipos',tit(nm))
    if c.startswith('64'): return ('personal',None)
    if c.startswith('609') or c.startswith('600') or c.startswith('601') or c.startswith('602') or c.startswith('606') or c.startswith('61'): return ('compras',tit(nm))
    if c.startswith('63') or re.search(r'\bIBI\b|TASA DE BASURA|IMPUESTO',u): return ('impuestos',tit(nm))
    if c[:2] in ('66','67','68','69'): return ('financieros',tit(nm))
    if re.search(r'GRUPOS MUSICALES|TECNICO DE SONIDO|TÉCNICO DE SONIDO',u): return ('explot','Artistas y técnico de sonido')
    if re.search(r'GLOVO|UBER',u): return ('explot','Comisiones de reparto (Glovo, Uber)')
    if re.search(r'LAVANDER',u): return ('explot','Lavandería')
    if re.search(r'LIMPIEZA',u): return ('explot','Limpieza')
    if re.search(r'MENAJE',u): return ('explot','Menaje')
    g={'621':'Alquileres','622':'Reparaciones y mantenimiento','623':'Asesorías y profesionales','624':'Transportes','625':'Seguros','626':'Bancos y comisiones de cobro','627':'Publicidad y reservas','628':'Suministros','629':'Otros servicios','607':'Trabajos de otras empresas'}
    return ('explot',g.get(c[:3],'Otros gastos'))
def construir(path, archivo):
    tot,names,last=leer(path); meses={}
    for c,ms in tot.items():
        k,et=clase(c,names[c])
        for m,v in ms.items():
            M=meses.setdefault(m,{'compras':0,'personal':0,'explot':0,'anticipos':0,'impuestos':0,'inversiones':0,'financieros':0,'det':collections.defaultdict(float),'detC':collections.defaultdict(float),'detA':collections.defaultdict(float),'detF':collections.defaultdict(float)})
            M[k]+=v
            if k=='explot': M['det'][et]+=v
            elif k=='compras': M['detC'][et]+=v
            elif k=='anticipos': M['detA'][et]+=v
            elif k in('impuestos','financieros'): M['detF'][et]+=v
    out={}
    r2=lambda x: round(x,2)
    for m,M in sorted(meses.items()):
        L=lambda d: [{'n':k,'v':r2(v)} for k,v in sorted(d.items(), key=lambda x:-x[1]) if abs(v)>0.5]
        out[m]={'mes':m,'compras':r2(M['compras']),'personal':r2(M['personal']),'anticipos':r2(M['anticipos']),'impuestos':r2(M['impuestos']),'inversiones':0,'financieros':r2(M['financieros']),
                'generales':r2(M['explot']+M['anticipos']+M['impuestos']),
                'detalle':{'generales':L(M['det']),'compras':L(M['detC']),'personal':[],'anticipos':[{'n':k,'v':r2(v),'f':''} for k,v in M['detA'].items()],'otros':L(M['detF'])},
                'fuente':'contabilidad'}
    return {'fuente':'contabilidad','archivo':archivo,'ultimoAsiento':last.strftime('%Y-%m-%d'),'meses':out}
R={'negra':construir('noldian.xlsx','gastos_Noldian_Market_18-12-2026.xlsx'),'trattoria':construir('santarcangelo.xlsx','gastos_Sant_Arcangelo_18-12-2026.xlsx'),'generado':datetime.datetime.now().isoformat()}
json.dump(R,open('portal_contabilidad.json','w'),ensure_ascii=False)
for s in ('negra','trattoria'):
    for m in ('2026-09','2026-10','2026-11'):
        x=R[s]['meses'][m]; ex=x['generales']-x['anticipos']-x['impuestos']
        print(s,m,'compras',round(x['compras']),'personal',round(x['personal']),'explot',round(ex),'antic',round(x['anticipos']),'imp',round(x['impuestos']),'fin',round(x['financieros']))
