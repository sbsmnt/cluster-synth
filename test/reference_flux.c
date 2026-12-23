// Runs Cobalt's Blur engine. stdin: blur wander tone level (int32 x 4), then float32 mono
// blocks of 32. stdout: the wash. Built by compare.mjs.
#include <stdio.h>
#include "spectral_freeze.h"
static struct spectral_freeze s;
int main(void) {
    int32_t v[4];float b[32];
    if(fread(v,4,4,stdin)!=4)return 1;
    sf_init(&s);sf_engine(&s,SF_ENGINE_BLUR);
    s.blur=v[0];s.bdrift=v[1];s.btone=v[2];s.blevel=v[3];
    while(fread(b,4,32,stdin)==32){sf_blur_process(&s,b,0,32);fwrite(b,4,32,stdout);}
    return 0;
}
