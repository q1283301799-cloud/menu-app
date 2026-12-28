/* v3.173 时间工具库（从 core-utils.js 拆出，加载在 core-utils 之后） */
/* =========================================================
   时间工具库（统一日期逻辑）
   ========================================================= */
const TimeUtil = {
  today(){
    const d = new Date();
    return this.format(d);
  },
  format(d){
    return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  },
  parse(dateStr){
    return new Date(dateStr + 'T00:00:00');
  },
  addDays(dateStr, n){
    const d = this.parse(dateStr);
    d.setDate(d.getDate() + n);
    return this.format(d);
  },
  yesterday(){
    return this.addDays(this.today(), -1);
  },
  tomorrow(){
    return this.addDays(this.today(), 1);
  },
  mondayOf(dateStr){
    const d = this.parse(dateStr);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return this.format(d);
  },
  compare(a, b){
    try{ return this.parse(a).getTime() - this.parse(b).getTime(); }catch(e){ return 0; }
  },
  weekday(dateStr){
    return ['日','一','二','三','四','五','六'][this.parse(dateStr).getDay()];
  },
  now(){
    const d = new Date();
    return `${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  },
  nowShort(){
    const d = new Date();
    return `${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  },
  nowFull(){
    const d = new Date();
    return `${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  },
  isToday(dateStr){
    return dateStr === this.today();
  }
};
