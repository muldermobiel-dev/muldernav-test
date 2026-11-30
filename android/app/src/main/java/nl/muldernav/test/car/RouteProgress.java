package nl.muldernav.test.car;

/** Route matching kept independent of Android for deterministic tests. */
public final class RouteProgress {
    public static double distance(double[] a,double[] b) {
        double r=Math.PI/180,x=(b[0]-a[0])*r*Math.cos((a[1]+b[1])*r/2),y=(b[1]-a[1])*r;
        return Math.hypot(x,y)*6371000;
    }
    public static final class Match {
        public final int segment;public final double along,offRoute;
        Match(int segment,double along,double offRoute){this.segment=segment;this.along=along;this.offRoute=offRoute;}
    }
    public static double[] cumulative(double[][] points) {
        double[] c=new double[points.length];
        for(int i=1;i<points.length;i++)c[i]=c[i-1]+distance(points[i-1],points[i]);
        return c;
    }
    public static Match match(double[][] points,double[] cumulative,double[] fix,double previous,boolean initial) {
        double best=Double.MAX_VALUE,along=previous;int segment=0;
        for(int i=1;i<points.length;i++){
            if(!initial&&(cumulative[i]<previous-50||cumulative[i-1]>previous+1500))continue;
            double[] a=points[i-1],b=points[i];double k=Math.cos(fix[1]*Math.PI/180);
            double x=(b[0]-a[0])*k,y=b[1]-a[1],px=(fix[0]-a[0])*k,py=fix[1]-a[1];
            double t=Math.max(0,Math.min(1,(px*x+py*y)/(x*x+y*y==0?1:x*x+y*y)));
            double off=distance(fix,new double[]{a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])});
            if(off<best-.5){best=off;segment=i-1;along=cumulative[i-1]+t*(cumulative[i]-cumulative[i-1]);}
        }
        return new Match(segment,along,best);
    }
    private RouteProgress(){}
}
