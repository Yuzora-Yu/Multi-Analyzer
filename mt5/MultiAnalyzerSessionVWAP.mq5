#property copyright "Multi-Analyzer"
#property version   "1.00"
#property description "Session VWAP for the chart's 1-minute candles, weighted by broker tick volume."
#property indicator_chart_window
#property indicator_buffers 5
#property indicator_plots   2
#property indicator_label1  "Session VWAP (M1 tick volume)"
#property indicator_type1   DRAW_LINE
#property indicator_color1  C'125,79,216'
#property indicator_width1  2
#property indicator_label2  "Session VWAP (M1 tick volume)"
#property indicator_type2   DRAW_LINE
#property indicator_color2  C'125,79,216'
#property indicator_width2  2

input color LineColor = C'125,79,216'; // VWAP line color

double SessionA[];
double SessionB[];
double PriceVolume[];
double VolumeSum[];
double SessionPlot[];
datetime oldestTime = 0;
bool initialValueLogged = false;

int OnInit()
{
   if(!SetIndexBuffer(0,SessionA,INDICATOR_DATA) ||
      !SetIndexBuffer(1,SessionB,INDICATOR_DATA) ||
      !SetIndexBuffer(2,PriceVolume,INDICATOR_CALCULATIONS) ||
      !SetIndexBuffer(3,VolumeSum,INDICATOR_CALCULATIONS) ||
      !SetIndexBuffer(4,SessionPlot,INDICATOR_CALCULATIONS))
      return INIT_FAILED;

   for(int plot=0; plot<2; plot++)
   {
      PlotIndexSetInteger(plot,PLOT_LINE_COLOR,LineColor);
      PlotIndexSetDouble(plot,PLOT_EMPTY_VALUE,EMPTY_VALUE);
   }
   IndicatorSetString(INDICATOR_SHORTNAME,"Multi-Analyzer Session VWAP (M1 ticks)");
   IndicatorSetInteger(INDICATOR_DIGITS,_Digits);
   return INIT_SUCCEEDED;
}

// A truncated first day has no reliable denominator. Accept it only when the
// first loaded minute is at the reported start of the symbol's trading day.
bool HasSessionStart(const datetime first)
{
   MqlDateTime day;
   if(!TimeToStruct(first,day))
      return false;

   const long secondsInDay=(long)first % 86400;
   datetime from,to;
   if(!SymbolInfoSessionTrade(_Symbol,(ENUM_DAY_OF_WEEK)day.day_of_week,0,from,to))
      return secondsInDay == 0;

   return secondsInDay <= (long)from % 86400;
}

int OnCalculate(const int rates_total,const int prev_calculated,const datetime &time[],
                const double &open[],const double &high[],const double &low[],
                const double &close[],const long &tick_volume[],const long &volume[],
                const int &spread[])
{
   if(rates_total==0)
      return 0;

   if(_Period!=PERIOD_M1)
   {
      if(prev_calculated==0)
      {
         ArrayInitialize(SessionA,EMPTY_VALUE);
         ArrayInitialize(SessionB,EMPTY_VALUE);
      }
      else
      {
         for(int i=prev_calculated-1; i<rates_total; i++)
         {
            SessionA[i]=EMPTY_VALUE;
            SessionB[i]=EMPTY_VALUE;
         }
      }
      return rates_total;
   }

   ArraySetAsSeries(time,false);
   ArraySetAsSeries(high,false);
   ArraySetAsSeries(low,false);
   ArraySetAsSeries(close,false);
   ArraySetAsSeries(tick_volume,false);

   const bool rebuild=prev_calculated<=0 || prev_calculated>rates_total || oldestTime!=time[0];
   const int start=rebuild ? 0 : prev_calculated-1;
   oldestTime=time[0];

   for(int i=start; i<rates_total; i++)
   {
      SessionA[i]=EMPTY_VALUE;
      SessionB[i]=EMPTY_VALUE;
      if(i==0)
      {
         SessionPlot[i]=0;
         PriceVolume[i]=0;
         VolumeSum[i]=HasSessionStart(time[i]) ? 0 : -1;
      }
      else if((long)time[i]/86400 != (long)time[i-1]/86400)
      {
         // Alternate plots between observed sessions so resets never connect
         // visually, including weekends and sessions separated by holidays.
         SessionPlot[i]=1-SessionPlot[i-1];
         PriceVolume[i]=0;
         VolumeSum[i]=0;
      }
      else
      {
         SessionPlot[i]=SessionPlot[i-1];
         PriceVolume[i]=PriceVolume[i-1];
         VolumeSum[i]=VolumeSum[i-1];
      }

      if(VolumeSum[i]<0)
         continue;
      if(tick_volume[i]>0)
      {
         const double weight=(double)tick_volume[i];
         const double typical=(high[i]+low[i]+close[i])/3.0;
         PriceVolume[i]+=typical*weight;
         VolumeSum[i]+=weight;
      }
      if(VolumeSum[i]<=0)
         continue;

      const double vwap=PriceVolume[i]/VolumeSum[i];
      if(SessionPlot[i]==0)
         SessionA[i]=vwap;
      else
         SessionB[i]=vwap;
   }

   const int closed=rates_total-2;
   if(!initialValueLogged && closed>=0 && VolumeSum[closed]>0)
   {
      initialValueLogged=true;
      PrintFormat("Session VWAP ready: %s M1 bar %s, VWAP %.8f, tick weight %.0f",
                  _Symbol,TimeToString(time[closed],TIME_DATE|TIME_MINUTES),
                  PriceVolume[closed]/VolumeSum[closed],VolumeSum[closed]);
   }
   return rates_total;
}
