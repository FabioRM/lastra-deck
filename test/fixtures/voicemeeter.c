// Standalone x64 test DLL for the Remote API binding. No audio devices or imports.
#define API __declspec(dllexport) long __stdcall
int _fltused=0;
static int online=0;
static float master=-12.0f;
static float send=1.0f;
static int equal(const char *a,const char *b) {
    while (*a && *b && *a==*b) {a++;b++;}
    return *a==*b;
}
API VBVMR_Login(void) {if (online) return -1;online=1;return 0;}
API VBVMR_Logout(void) {online=0;return 0;}
API VBVMR_IsParametersDirty(void) {return online?1:-1;}
API VBVMR_GetVoicemeeterType(long *value) {*value=2;return 0;}
API VBVMR_GetParameterFloat(const char *name,float *value) {
    if (!online) return -1;
    if (equal(name,"Bus[3].Gain")) *value=master;
    else if (equal(name,"Strip[2].B1")) *value=send;
    else *value=0;
    return 0;
}
API VBVMR_SetParameterFloat(const char *name,float value) {
    if (!online) return -1;
    if (equal(name,"Bus[3].Gain")) master=value;
    else if (equal(name,"Strip[2].B1")) send=value;
    else return -3;
    return 0;
}
