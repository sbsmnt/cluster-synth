// Runs Cobalt's Gazer reverb. stdin: its seven controls (int32), then float32 blocks of 32
// left and 32 right. stdout: the reverb in the same form. Built by compare.mjs.
#include <stdio.h>
#include "shoegaze.h"
static struct shoegaze s;
int main(void) {
    int32_t v[7];float b[64];
    if(fread(v,4,7,stdin)!=7)return 1;
    sg_init(&s);
    for(int i=0;i<7;i++)sg_event(&s,SG_SAT+i,v[i]);
    sg_reset_tail(&s);s.clearing=0;
    while(fread(b,4,64,stdin)==64){sg_run(&s,b,b+32,32,1.f);fwrite(b,4,64,stdout);}
    return 0;
}
