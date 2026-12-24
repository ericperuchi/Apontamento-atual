"""APONTAMENTO DE PRODUÇÃO V8.3 - evolução gerencial
Python 3 + Tkinter + SQLite. Execute: python apontamento_v8_plus.py
Mantém o banco apontamento_v8.db da V8 e acrescenta apontamentos, eficiência,
carga de máquina e relatórios por turno/máquina.
"""
import sqlite3, tkinter as tk
from tkinter import ttk, messagebox, simpledialog
from datetime import datetime

DB_NAME = "apontamento_v8.db"
STAGES = ["Liberação de produção", "Ferramentaria", "Guilhotina", "Puncionadeira paralelo", "Puncionadeira cônico", "Corte a laser", "Máquina Amada", "Dobradeira", "Calandra", "Solda", "Expedição", "Finalizada"]
MACHINES = [f"Paralelo {i}" for i in range(1,13)] + [f"Cônico {i}" for i in range(1,10)] + ["Guilhotina", "Corte a laser", "Máquina Amada", "Dobradeira", "Calandra", "Solda"]
SHIFTS = ["1º turno", "2º turno", "3º turno"]
DT_FMT = "%d/%m/%Y %H:%M"

def stamp(): return datetime.now().strftime("%Y-%m-%d %H:%M:%S")
def parse_dt(s): return datetime.strptime(s.strip(), DT_FMT)
def num(s): return float(str(s).replace(',', '.'))
def fmt_hours(v): return f"{v:.2f} h"

class DB:
    def __init__(self):
        self.c=sqlite3.connect(DB_NAME); self.c.row_factory=sqlite3.Row
        self.c.execute("PRAGMA foreign_keys=ON")
        self.c.executescript("""
        CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, op TEXT UNIQUE NOT NULL, product TEXT NOT NULL, quantity REAL NOT NULL DEFAULT 0, priority TEXT NOT NULL DEFAULT 'Normal', stage TEXT NOT NULL, machine TEXT DEFAULT '', due_date TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'Em andamento', notes TEXT DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, action TEXT NOT NULL, from_stage TEXT DEFAULT '', to_stage TEXT DEFAULT '', machine TEXT DEFAULT '', operator TEXT DEFAULT '', details TEXT DEFAULT '', created_at TEXT NOT NULL, FOREIGN KEY(order_id) REFERENCES orders(id));
        CREATE TABLE IF NOT EXISTS machines(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, active INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE IF NOT EXISTS production_entries(id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, machine TEXT NOT NULL, operator TEXT DEFAULT '', shift TEXT NOT NULL, start_at TEXT NOT NULL, end_at TEXT NOT NULL, produced REAL NOT NULL DEFAULT 0, rejected REAL NOT NULL DEFAULT 0, downtime_min REAL NOT NULL DEFAULT 0, stop_reason TEXT DEFAULT '', target_hour REAL NOT NULL DEFAULT 0, notes TEXT DEFAULT '', created_at TEXT NOT NULL, FOREIGN KEY(order_id) REFERENCES orders(id));
        """)
        for m in MACHINES: self.c.execute("INSERT OR IGNORE INTO machines(name) VALUES(?)",(m,))
        self.c.commit()
    def orders(self, all_=False):
        q="SELECT * FROM orders" + ("" if all_ else " WHERE status!='Finalizada'") + " ORDER BY CASE priority WHEN 'Urgente' THEN 0 WHEN 'Alta' THEN 1 ELSE 2 END, updated_at"
        return self.c.execute(q).fetchall()
    def add_order(self, op, product, qty, priority, due, notes):
        t=stamp(); cur=self.c.execute("INSERT INTO orders(op,product,quantity,priority,stage,due_date,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",(op,product,qty,priority,STAGES[0],due,notes,t,t)); self.c.execute("INSERT INTO history(order_id,action,to_stage,details,created_at) VALUES(?,?,?,?,?)",(cur.lastrowid,"OP cadastrada",STAGES[0],"Cadastro inicial",t)); self.c.commit()
    def move(self, oid, stage, machine, operator):
        old=self.c.execute("SELECT stage FROM orders WHERE id=?",(oid,)).fetchone()[0]; t=stamp(); status="Finalizada" if stage=="Finalizada" else "Em andamento"
        self.c.execute("UPDATE orders SET stage=?,machine=?,status=?,updated_at=? WHERE id=?",(stage,machine,status,t,oid)); self.c.execute("INSERT INTO history(order_id,action,from_stage,to_stage,machine,operator,created_at) VALUES(?,?,?,?,?,?,?)",(oid,"Transferência confirmada",old,stage,machine,operator,t)); self.c.commit()
    def add_entry(self, d):
        self.c.execute("INSERT INTO production_entries(order_id,machine,operator,shift,start_at,end_at,produced,rejected,downtime_min,stop_reason,target_hour,notes,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",(d['order_id'],d['machine'],d['operator'],d['shift'],d['start'],d['end'],d['produced'],d['rejected'],d['downtime'],d['reason'],d['target'],d['notes'],stamp()))
        self.c.execute("UPDATE orders SET machine=?,updated_at=? WHERE id=?",(d['machine'],stamp(),d['order_id'])); self.c.commit()
    def entries(self): return self.c.execute("SELECT p.*,o.op,o.product FROM production_entries p JOIN orders o ON o.id=p.order_id ORDER BY p.id DESC").fetchall()
    def report(self):
        return self.c.execute("SELECT machine,shift,COUNT(*) records,SUM(produced) produced,SUM(rejected) rejected,SUM((julianday(end_at)-julianday(start_at))*24) gross_hours,SUM(downtime_min)/60.0 downtime,SUM(CASE WHEN target_hour>0 THEN target_hour*((julianday(end_at)-julianday(start_at))*24-downtime_min/60.0) ELSE 0 END) expected,SUM(target_hour) target_sum FROM production_entries GROUP BY machine,shift ORDER BY machine,shift").fetchall()

class App(tk.Tk):
 def __init__(self):
  super().__init__(); self.db=DB(); self.title("ERP - Apontamento de Produção V8.3"); self.geometry("1440x850"); self.minsize(1100,680)
  style=ttk.Style(self)
  try: style.theme_use('clam')
  except tk.TclError: pass
  style.configure('Treeview',rowheight=27); style.configure('Title.TLabel',font=('Segoe UI',17,'bold'))
  ttk.Label(self,text="APONTAMENTO DE PRODUÇÃO | V8.3",style='Title.TLabel',padding=12).pack(anchor='w')
  self.tabs=ttk.Notebook(self); self.tabs.pack(fill='both',expand=True,padx=10,pady=8)
  self.tab_dashboard=ttk.Frame(self.tabs,padding=10); self.tab_orders=ttk.Frame(self.tabs,padding=8); self.tab_entries=ttk.Frame(self.tabs,padding=8); self.tab_reports=ttk.Frame(self.tabs,padding=8); self.tab_load=ttk.Frame(self.tabs,padding=8)
  self.tabs.add(self.tab_dashboard,text='Dashboard'); self.tabs.add(self.tab_orders,text='Ordens de produção'); self.tabs.add(self.tab_entries,text='Apontamentos'); self.tabs.add(self.tab_reports,text='Eficiência e turnos'); self.tabs.add(self.tab_load,text='Carga das máquinas')
  self.build_dashboard(); self.build_orders(); self.build_entries(); self.build_reports(); self.build_load(); self.refresh_all()
 def table(self,parent,cols,heads,widths):
  f=ttk.Frame(parent); f.pack(fill='both',expand=True,pady=6); t=ttk.Treeview(f,columns=cols,show='headings')
  for c,h,w in zip(cols,heads,widths): t.heading(c,text=h); t.column(c,width=w,anchor='w')
  sy=ttk.Scrollbar(f,orient='vertical',command=t.yview); sx=ttk.Scrollbar(f,orient='horizontal',command=t.xview); t.configure(yscrollcommand=sy.set,xscrollcommand=sx.set); t.grid(row=0,column=0,sticky='nsew'); sy.grid(row=0,column=1,sticky='ns'); sx.grid(row=1,column=0,sticky='ew'); f.rowconfigure(0,weight=1); f.columnconfigure(0,weight=1); return t

 def build_dashboard(self):
  head=ttk.Frame(self.tab_dashboard); head.pack(fill='x',pady=(0,8))
  ttk.Label(head,text='VISÃO GERAL DA PRODUÇÃO',font=('Segoe UI',16,'bold')).pack(side='left')
  ttk.Button(head,text='Atualizar painel',command=self.refresh_all).pack(side='right')
  self.dash_cards=ttk.Frame(self.tab_dashboard); self.dash_cards.pack(fill='x',pady=5)
  self.dash_vars={}
  cards=[('active','OPs em andamento'),('urgent','Prioridade urgente'),('overdue','OPs atrasadas'),('done','OPs finalizadas'),('produced','Peças produzidas hoje'),('eff','Eficiência geral')]
  for i,(key,label) in enumerate(cards):
   card=ttk.LabelFrame(self.dash_cards,text=label,padding=12)
   card.grid(row=i//3,column=i%3,sticky='nsew',padx=5,pady=5)
   v=tk.StringVar(value='0'); ttk.Label(card,textvariable=v,font=('Segoe UI',19,'bold')).pack(anchor='center'); self.dash_vars[key]=v
  for i in range(3): self.dash_cards.columnconfigure(i,weight=1)
  mid=ttk.Frame(self.tab_dashboard); mid.pack(fill='both',expand=True,pady=8)
  left=ttk.LabelFrame(mid,text='OPs por setor',padding=8); left.pack(side='left',fill='both',expand=True,padx=(0,5))
  self.stage_tree=self.table(left,('stage','count'),('Setor','Quantidade'),(260,100))
  right=ttk.LabelFrame(mid,text='Alertas e atenção',padding=8); right.pack(side='left',fill='both',expand=True,padx=(5,0))
  self.alert_tree=self.table(right,('level','op','message'),('Nível','OP','Situação'),(90,90,300))
  ttk.Label(self.tab_dashboard,text='Indicadores calculados com os apontamentos cadastrados. A eficiência considera a meta/hora informada em cada registro.',foreground='#526273').pack(anchor='w',pady=4)

 def refresh_dashboard(self):
  if not hasattr(self,'dash_vars'): return
  orders=self.db.orders(all_=True); today=datetime.now().strftime('%Y-%m-%d')
  active=[o for o in orders if o['status']!='Finalizada']; urgent=[o for o in active if o['priority']=='Urgente']
  overdue=[o for o in active if o['due_date'] and o['due_date']<today]; done=[o for o in orders if o['status']=='Finalizada']
  entries=self.db.entries(); today_entries=[e for e in entries if e['start_at'][:10]==today]
  produced=sum(e['produced'] for e in today_entries); expected=0.0
  for e in entries:
   a=datetime.strptime(e['start_at'],'%Y-%m-%d %H:%M:%S'); b=datetime.strptime(e['end_at'],'%Y-%m-%d %H:%M:%S')
   productive=max(0,(b-a).total_seconds()/3600-e['downtime_min']/60); expected+=e['target_hour']*productive
  total_produced=sum(e['produced'] for e in entries); efficiency=total_produced/expected*100 if expected>0 else 0
  vals={'active':len(active),'urgent':len(urgent),'overdue':len(overdue),'done':len(done),'produced':f'{produced:g}','eff':f'{efficiency:.1f}%'}
  for k,v in vals.items(): self.dash_vars[k].set(str(v))
  for tree in (self.stage_tree,self.alert_tree):
   for item in tree.get_children(): tree.delete(item)
  for stage in STAGES:
   count=sum(o['stage']==stage and o['status']!='Finalizada' for o in orders)
   if count: self.stage_tree.insert('','end',values=(stage,count))
  alerts=[]
  for o in active:
   if o['due_date'] and o['due_date']<today: alerts.append(('ATRASADA',o['op'],f"Prazo vencido — {o['stage']}"))
   try:
    updated=datetime.strptime(o['updated_at'],'%Y-%m-%d %H:%M:%S'); hours=(datetime.now()-updated).total_seconds()/3600
    if hours>24: alerts.append(('PARADA',o['op'],f'Sem atualização há {hours:.0f} h — {o["stage"]}'))
   except Exception: pass
   if o['priority']=='Urgente': alerts.append(('URGENTE',o['op'],f"Prioridade urgente — {o['stage']}"))
  for level,op,msg in alerts[:100]: self.alert_tree.insert('','end',values=(level,op,msg))
  if not alerts: self.alert_tree.insert('','end',values=('OK','—','Nenhum alerta no momento'))

 def build_orders(self):
  bar=ttk.Frame(self.tab_orders); bar.pack(fill='x')
  for label,cmd in [('+ Nova OP',self.new_order),('Transferir etapa',self.move_order),('Histórico',self.history),('Atualizar',self.refresh_all)]: ttk.Button(bar,text=label,command=cmd).pack(side='left',padx=3)
  self.op_tree=self.table(self.tab_orders,('op','product','qty','priority','stage','machine','due','status'),('OP','Produto','Quantidade','Prioridade','Setor atual','Máquina','Prazo','Status'),(100,210,90,90,190,130,100,110))
  self.kpi=ttk.Label(self.tab_orders,text='',font=('Segoe UI',10,'bold')); self.kpi.pack(anchor='w',pady=5)
 def build_entries(self):
  bar=ttk.Frame(self.tab_entries); bar.pack(fill='x'); ttk.Button(bar,text='+ Novo apontamento',command=self.new_entry).pack(side='left'); ttk.Button(bar,text='Atualizar',command=self.refresh_all).pack(side='left',padx=5)
  self.entry_tree=self.table(self.tab_entries,('op','product','machine','operator','shift','start','end','produced','rejected','downtime','productive'),('OP','Produto','Máquina','Operador','Turno','Início','Fim','Produzido','Refugo','Parada min','Horas produtivas'),(90,170,130,120,90,135,135,85,75,85,110))
  ttk.Label(self.tab_entries,text='Jornada de referência: 06:30–11:00 e 12:00–16:18 (8h48/dia). O intervalo deve ficar fora do período informado ou ser registrado como parada.',foreground='#526273').pack(anchor='w',pady=4)
 def build_reports(self):
  bar=ttk.Frame(self.tab_reports); bar.pack(fill='x'); ttk.Button(bar,text='Atualizar relatório',command=self.refresh_reports).pack(side='left')
  self.report_tree=self.table(self.tab_reports,('machine','shift','count','produced','rejected','gross','down','productive','expected','eff'),('Máquina','Turno','Registros','Produzido','Refugo','Horas totais','Paradas h','Horas produtivas','Meta prevista','Eficiência'),(150,100,90,100,90,110,100,120,110,100))
  self.report_summary=ttk.Label(self.tab_reports,text='',font=('Segoe UI',11,'bold')); self.report_summary.pack(anchor='w',pady=8)
  ttk.Label(self.tab_reports,text='Eficiência = quantidade produzida ÷ (meta por hora × horas produtivas). Carga = horas produtivas ÷ 8,8 h por dia. A meta/hora deve ser informada em cada apontamento.',foreground='#526273',wraplength=1100).pack(anchor='w')
 def selected(self,tree):
  s=tree.selection()
  if not s: messagebox.showinfo('Selecione','Selecione um registro na tabela.'); return None
  return int(s[0])
 def new_order(self):
  w=tk.Toplevel(self); w.title('Nova ordem de produção'); w.transient(self); w.grab_set(); fields={}
  for i,(lab,key) in enumerate([('Número da OP','op'),('Produto / descrição','product'),('Quantidade programada','qty'),('Prazo DD/MM/AAAA (opcional)','due'),('Observações','notes')]): ttk.Label(w,text=lab).grid(row=i,column=0,sticky='w',padx=8,pady=5); e=ttk.Entry(w,width=38); e.grid(row=i,column=1,padx=8,pady=5); fields[key]=e
  ttk.Label(w,text='Prioridade').grid(row=5,column=0,sticky='w',padx=8); pr=ttk.Combobox(w,values=['Normal','Alta','Urgente'],state='readonly'); pr.set('Normal'); pr.grid(row=5,column=1,sticky='ew',padx=8)
  def save():
   try:
    op=fields['op'].get().strip(); prod=fields['product'].get().strip(); q=num(fields['qty'].get()); due=fields['due'].get().strip()
    if not op or not prod or q<=0: raise ValueError('Informe OP, produto e quantidade maior que zero.')
    if due: due=datetime.strptime(due,'%d/%m/%Y').strftime('%Y-%m-%d')
    self.db.add_order(op,prod,q,pr.get(),due,fields['notes'].get()); w.destroy(); self.refresh_all()
   except sqlite3.IntegrityError: messagebox.showerror('OP existente','Já existe uma OP com esse número.',parent=w)
   except Exception as e: messagebox.showerror('Dados inválidos',str(e),parent=w)
  ttk.Button(w,text='Salvar OP',command=save).grid(row=6,column=1,sticky='e',padx=8,pady=10)
 def move_order(self):
  oid=self.selected(self.op_tree)
  if oid is None:return
  o=self.db.c.execute('SELECT * FROM orders WHERE id=?',(oid,)).fetchone(); idx=STAGES.index(o['stage']) if o['stage'] in STAGES else 0
  w=tk.Toplevel(self); w.title('Transferir OP'); w.transient(self); w.grab_set()
  ttk.Label(w,text=f"OP {o['op']} — setor atual: {o['stage']}").grid(row=0,column=0,columnspan=2,padx=10,pady=8)
  ttk.Label(w,text='Próximo setor').grid(row=1,column=0,padx=8,pady=5); stage=ttk.Combobox(w,values=STAGES,state='readonly',width=32); stage.set(STAGES[min(idx+1,len(STAGES)-1)]); stage.grid(row=1,column=1,padx=8,pady=5)
  ttk.Label(w,text='Máquina').grid(row=2,column=0,padx=8,pady=5); machine=ttk.Combobox(w,values=MACHINES,width=32); machine.set(o['machine'] or ''); machine.grid(row=2,column=1,padx=8,pady=5)
  ttk.Label(w,text='Operador').grid(row=3,column=0,padx=8,pady=5); operator=ttk.Entry(w,width=35); operator.grid(row=3,column=1,padx=8,pady=5)
  def save():
   if not operator.get().strip(): messagebox.showerror('Falta operador','Informe o operador.',parent=w); return
   if messagebox.askyesno('Confirmar',f"Mover OP {o['op']} para {stage.get()}?",parent=w): self.db.move(oid,stage.get(),machine.get(),operator.get().strip()); w.destroy(); self.refresh_all()
  ttk.Button(w,text='Confirmar transferência',command=save).grid(row=4,column=1,sticky='e',padx=8,pady=10)
 def history(self):
  oid=self.selected(self.op_tree)
  if oid is None:return
  o=self.db.c.execute('SELECT op FROM orders WHERE id=?',(oid,)).fetchone(); w=tk.Toplevel(self); w.title('Histórico da OP '+o['op']); t=self.table(w,('date','action','old','new','machine','operator','details'),('Data/hora','Ação','Setor anterior','Setor novo','Máquina','Operador','Detalhes'),(140,150,150,150,120,120,250))
  for r in self.db.c.execute('SELECT * FROM history WHERE order_id=? ORDER BY id DESC',(oid,)): t.insert('','end',values=(r['created_at'],r['action'],r['from_stage'],r['to_stage'],r['machine'],r['operator'],r['details']))
 def new_entry(self):
  orders=self.db.orders(all_=True)
  if not orders: messagebox.showinfo('Sem OP','Cadastre uma OP antes de apontar.'); return
  w=tk.Toplevel(self); w.title('Novo apontamento de produção'); w.transient(self); w.grab_set(); w.resizable(False,False)
  opmap={f"{o['op']} — {o['product']}":o['id'] for o in orders}; vals={}
  def field(row,label,key,kind='entry',options=None,default=''):
   ttk.Label(w,text=label).grid(row=row,column=0,sticky='w',padx=8,pady=4)
   if kind=='combo': x=ttk.Combobox(w,values=options,state='readonly',width=34); x.set(default or (options[0] if options else ''))
   else: x=ttk.Entry(w,width=37); x.insert(0,default)
   x.grid(row=row,column=1,padx=8,pady=4); vals[key]=x
  field(0,'Ordem de produção','order','combo',list(opmap)); field(1,'Máquina','machine','combo',MACHINES); field(2,'Operador','operator'); field(3,'Turno','shift','combo',SHIFTS); field(4,'Início (DD/MM/AAAA HH:MM)','start','entry',default=datetime.now().replace(hour=6,minute=30,second=0,microsecond=0).strftime(DT_FMT)); field(5,'Fim (DD/MM/AAAA HH:MM)','end','entry',default=datetime.now().strftime(DT_FMT)); field(6,'Quantidade produzida','produced'); field(7,'Quantidade rejeitada/refugo','rejected',default='0'); field(8,'Parada (minutos)','downtime',default='0'); field(9,'Motivo da parada','reason'); field(10,'Meta da máquina (peças/hora)','target'); field(11,'Observações','notes')
  def save():
   try:
    a=parse_dt(vals['start'].get()); b=parse_dt(vals['end'].get()); prod=num(vals['produced'].get()); rej=num(vals['rejected'].get() or 0); down=num(vals['downtime'].get() or 0); target=num(vals['target'].get() or 0); gross=(b-a).total_seconds()/60
    if b<=a or prod<0 or rej<0 or down<0 or down>=gross or target<0: raise ValueError('Confira horários, quantidades, parada e meta.')
    if not vals['operator'].get().strip(): raise ValueError('Informe o operador.')
    d={'order_id':opmap[vals['order'].get()],'machine':vals['machine'].get(),'operator':vals['operator'].get().strip(),'shift':vals['shift'].get(),'start':a.strftime('%Y-%m-%d %H:%M:%S'),'end':b.strftime('%Y-%m-%d %H:%M:%S'),'produced':prod,'rejected':rej,'downtime':down,'reason':vals['reason'].get(),'target':target,'notes':vals['notes'].get()}
    self.db.add_entry(d); w.destroy(); self.refresh_all()
   except Exception as e: messagebox.showerror('Dados inválidos',str(e),parent=w)
  ttk.Button(w,text='Salvar apontamento',command=save).grid(row=12,column=1,sticky='e',padx=8,pady=10)
 def refresh_all(self):
  for t in (self.op_tree,self.entry_tree):
   for x in t.get_children():t.delete(x)
  orders=self.db.orders(all_=True)
  for o in orders:
   due=datetime.strptime(o['due_date'],'%Y-%m-%d').strftime('%d/%m/%Y') if o['due_date'] else '-'
   self.op_tree.insert('','end',iid=str(o['id']),values=(o['op'],o['product'],f"{o['quantity']:g}",o['priority'],o['stage'],o['machine'] or '-',due,o['status']))
  active=sum(o['status']!='Finalizada' for o in orders); urgent=sum(o['priority']=='Urgente' and o['status']!='Finalizada' for o in orders); done=sum(o['status']=='Finalizada' for o in orders)
  self.kpi.config(text=f'OPs em andamento: {active}     Urgentes: {urgent}     Finalizadas: {done}     Total: {len(orders)}')
  for e in self.db.entries():
   gross=(datetime.strptime(e['end_at'],'%Y-%m-%d %H:%M:%S')-datetime.strptime(e['start_at'],'%Y-%m-%d %H:%M:%S')).total_seconds()/3600; productive=max(0,gross-e['downtime_min']/60)
   self.entry_tree.insert('','end',iid=str(e['id']),values=(e['op'],e['product'],e['machine'],e['operator'],e['shift'],datetime.strptime(e['start_at'],'%Y-%m-%d %H:%M:%S').strftime(DT_FMT),datetime.strptime(e['end_at'],'%Y-%m-%d %H:%M:%S').strftime(DT_FMT),f"{e['produced']:g}",f"{e['rejected']:g}",f"{e['downtime_min']:g}",fmt_hours(productive)))
  self.refresh_reports(); self.refresh_load(); self.refresh_dashboard()
 def refresh_reports(self):
  for x in self.report_tree.get_children():self.report_tree.delete(x)
  total_prod=total_rej=total_hours=total_expected=0
  for r in self.db.report():
   gross=r['gross_hours'] or 0; down=r['downtime'] or 0; productive=max(0,gross-down); expected=r['expected'] or 0; eff=(r['produced']/expected*100) if expected>0 else 0
   self.report_tree.insert('','end',values=(r['machine'],r['shift'],r['records'],f"{r['produced'] or 0:g}",f"{r['rejected'] or 0:g}",fmt_hours(gross),fmt_hours(down),fmt_hours(productive),f"{expected:.1f}" if expected else '—',f"{eff:.1f}%" if expected else 'Sem meta'))
   total_prod+=r['produced'] or 0; total_rej+=r['rejected'] or 0; total_hours+=productive; total_expected+=expected
  eff=total_prod/total_expected*100 if total_expected else 0; load=total_hours/(8.8*len({(e['machine'],e['shift'],e['start_at'][:10]) for e in self.db.entries()}))*100 if self.db.entries() else 0
  self.report_summary.config(text=f'Produção registrada: {total_prod:g} peças   |   Refugo: {total_rej:g}   |   Horas produtivas: {total_hours:.2f} h   |   Eficiência geral: {eff:.1f}%'+(f'   |   Carga estimada: {load:.1f}%' if self.db.entries() else ''))

 def build_load(self):
  head=ttk.Frame(self.tab_load); head.pack(fill='x',pady=(0,8))
  ttk.Label(head,text='ANÁLISE DE CARGA POR MÁQUINA',font=('Segoe UI',14,'bold')).pack(side='left')
  filters=ttk.LabelFrame(self.tab_load,text='Período de análise (DD/MM/AAAA)',padding=8); filters.pack(fill='x',pady=5)
  today=datetime.now(); month_start=today.replace(day=1)
  ttk.Label(filters,text='De:').pack(side='left',padx=(0,4)); self.load_start=ttk.Entry(filters,width=12); self.load_start.insert(0,month_start.strftime('%d/%m/%Y')); self.load_start.pack(side='left')
  ttk.Label(filters,text='Até:').pack(side='left',padx=(12,4)); self.load_end=ttk.Entry(filters,width=12); self.load_end.insert(0,today.strftime('%d/%m/%Y')); self.load_end.pack(side='left')
  ttk.Button(filters,text='Calcular carga',command=self.refresh_load).pack(side='left',padx=12)
  self.load_summary=ttk.Label(self.tab_load,text='',font=('Segoe UI',10,'bold')); self.load_summary.pack(anchor='w',pady=6)
  body=ttk.Frame(self.tab_load); body.pack(fill='both',expand=True)
  left=ttk.LabelFrame(body,text='Horas e ocupação por máquina',padding=6); left.pack(side='left',fill='both',expand=True,padx=(0,5))
  self.load_tree=self.table(left,('machine','hours','capacity','load','days'),('Máquina','Horas produtivas','Capacidade disponível','Carga %','Dias úteis'),(170,130,150,90,90))
  right=ttk.LabelFrame(body,text='Comparativo visual de carga',padding=6); right.pack(side='left',fill='both',expand=True,padx=(5,0))
  self.load_canvas=tk.Canvas(right,bg='white',highlightthickness=0,height=360)
  self.load_canvas.pack(fill='both',expand=True)
  ttk.Label(self.tab_load,text='Critério: capacidade disponível = dias úteis (segunda a sexta) × 8h48 por dia. Carga = horas produtivas registradas ÷ capacidade disponível × 100. Horas de parada são descontadas.',foreground='#526273',wraplength=1200).pack(anchor='w',pady=5)

 def refresh_load(self):
  if not hasattr(self,'load_tree'): return
  try:
   start=datetime.strptime(self.load_start.get().strip(),'%d/%m/%Y').date()
   end=datetime.strptime(self.load_end.get().strip(),'%d/%m/%Y').date()
   if end<start: raise ValueError('A data final deve ser igual ou posterior à inicial.')
  except Exception as e:
   messagebox.showerror('Período inválido',str(e)); return
  days=0; d=start
  from datetime import timedelta
  while d<=end:
   if d.weekday()<5: days+=1
   d+=timedelta(days=1)
  capacity=days*8.8
  rows={}
  for e in self.db.entries():
   day=datetime.strptime(e['start_at'],'%Y-%m-%d %H:%M:%S').date()
   if start<=day<=end:
    a=datetime.strptime(e['start_at'],'%Y-%m-%d %H:%M:%S'); b=datetime.strptime(e['end_at'],'%Y-%m-%d %H:%M:%S')
    productive=max(0,(b-a).total_seconds()/3600-e['downtime_min']/60)
    rows[e['machine']]=rows.get(e['machine'],0)+productive
  for x in self.load_tree.get_children(): self.load_tree.delete(x)
  ranked=[]
  for machine,hours in sorted(rows.items()):
   pct=hours/capacity*100 if capacity else 0
   self.load_tree.insert('','end',values=(machine,f'{hours:.2f} h',f'{capacity:.2f} h' if capacity else '0 h',f'{pct:.1f}%',days))
   ranked.append((machine,pct,hours))
  self.load_summary.config(text=f'Período: {start.strftime("%d/%m/%Y")} a {end.strftime("%d/%m/%Y")}  |  Dias úteis: {days}  |  Capacidade por máquina: {capacity:.2f} h  |  Máquinas com apontamento: {len(rows)}')
  self.load_canvas.delete('all')
  self.load_canvas.update_idletasks()
  width=max(420,self.load_canvas.winfo_width()); height=max(300,self.load_canvas.winfo_height())
  if not ranked:
   self.load_canvas.create_text(width/2,height/2,text='Sem apontamentos no período selecionado',fill='#526273',font=('Segoe UI',11))
   return
  ranked=sorted(ranked,key=lambda x:x[1],reverse=True)[:12]
  maxv=max(100,max(v for _,v,_ in ranked)); left=125; top=18; barh=22; gap=9; chartw=max(180,width-left-65)
  for i,(machine,pct,hours) in enumerate(ranked):
   y=top+i*(barh+gap)
   self.load_canvas.create_text(left-8,y+barh/2,text=machine,anchor='e',font=('Segoe UI',8))
   self.load_canvas.create_rectangle(left,y,left+chartw,y+barh,fill='#edf1f5',outline='')
   self.load_canvas.create_rectangle(left,y,left+chartw*min(pct/maxv,1),y+barh,fill='#2878b8',outline='')
   self.load_canvas.create_text(min(left+chartw*min(pct/maxv,1)+5,left+chartw+35),y+barh/2,text=f'{pct:.1f}%',anchor='w',font=('Segoe UI',8,'bold'))
  self.load_canvas.create_text(left,height-12,text='Carga (%) — referência de capacidade: 100%',anchor='w',fill='#526273',font=('Segoe UI',8))

if __name__=='__main__':
 App().mainloop()
