import { Component, ElementRef, effect, inject, input, viewChild } from '@angular/core';
import { Chart, LineController, LineElement, PointElement, BarController, BarElement, DoughnutController, ArcElement,
  CategoryScale, LinearScale, Tooltip, Filler, type ChartConfiguration, type ChartOptions, type BarElement as BarPoint } from 'chart.js';
import { Workspace } from './workspace';

Chart.register(LineController,LineElement,PointElement,BarController,BarElement,DoughnutController,ArcElement,CategoryScale,LinearScale,Tooltip,Filler);
export interface Series { label:string; data:number[]; color:string; background?:string; }
@Component({
  selector:'tl-chart',
  template:'<div class="chart-canvas"><canvas #canvas role="img" [attr.aria-label]="summary()">{{summary()}}</canvas></div>',
})
export class Plot {
  readonly kind = input<'line'|'bar'|'doughnut'>('line');
  readonly labels = input.required<string[]>();
  readonly series = input.required<Series[]>();
  readonly summary = input.required<string>();
  readonly countAxis = input(false);
  readonly colors = input<string[]>([]);
  private readonly store = inject(Workspace);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  constructor() {
    effect(cleanup => {
      const canvas = this.canvas()?.nativeElement;
      const kind = this.kind();
      const labels = this.labels();
      const series = this.series();
      const colors = this.colors();
      const countAxis = this.countAxis();
      const maxValue=Math.max(0,...series.flatMap(item=>item.data));
      const dark = this.store.dark();
      if (!canvas) return;
      const text = dark ? '#a5b4c7' : '#52637a';
      const grid = dark ? '#29394e' : '#e8eef3';
      const border = dark ? '#111c2c' : '#ffffff';
      const options:ChartOptions = {
        responsive:true,maintainAspectRatio:false,animation:false,
        plugins:{tooltip:{enabled:labels[0]!=='No records'}},
        ...(kind === 'doughnut' ? {cutout:'62%',layout:{padding:2}} : {
          layout:{padding:{top:7,right:8,left:0,bottom:0}},
          scales:{
            x:{grid:{display:false},border:{color:grid},ticks:{color:text,font:{family:'Inter Variable',size:11},padding:3}},
            y:{beginAtZero:true,suggestedMax:countAxis?Math.max(1,Math.ceil(maxValue*1.12)):maxValue*1.12,grid:{color:grid,drawTicks:false},border:{display:false},
              ticks:{color:text,padding:7,maxTicksLimit:7,precision:countAxis?0:undefined,font:{family:'Inter Variable',size:11}}},
          },
        }),
      };
      const config:ChartConfiguration = {type:kind,data:{labels,datasets:series.map((item,index) => ({
        label:item.label,data:item.data,borderColor:kind==='doughnut'?border:item.color,
        backgroundColor:colors.length?colors:item.background || item.color,
        borderWidth:kind==='line'?2:1,
        ...(kind==='line' ? {fill:index===0 && !!item.background,tension:.25,pointRadius:3,pointBackgroundColor:border,pointHoverRadius:5} : {}),
        ...(kind==='bar' ? {borderSkipped:false,borderRadius:4,categoryPercentage:.78,barPercentage:.88} : {}),
        ...(kind==='doughnut' ? {hoverOffset:4} : {}),
      }))},options,plugins:kind==='bar' && labels.length<=10 && series.length===1?[{
        id:'tradeLensBarLabels',
        afterDatasetsDraw(chart){
          const {ctx}=chart;
          ctx.save();
          ctx.font='600 11px Inter Variable, sans-serif';
          ctx.textAlign='center';
          ctx.textBaseline='bottom';
          ctx.fillStyle=text;
          for(const [index,bar] of chart.getDatasetMeta(0).data.entries()){
            const value=series[0].data[index];
            if(value>0)ctx.fillText(String(value),(bar as BarPoint).x,(bar as BarPoint).y-4);
          }
          ctx.restore();
        },
      }]:[]};
      const chart = new Chart(canvas,config);
      cleanup(()=>chart.destroy());
    });
  }
}
