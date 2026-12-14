#define API __declspec(dllexport)
static int owned,axis,pressed;
API int vJoyEnabled(void){return 1;}
API int DriverMatch(unsigned short *dll,unsigned short *driver){*dll=*driver=0x219;return 1;}
API int GetVJDStatus(unsigned int id){return id==3?2:owned?0:1;}
API int GetVJDButtonNumber(unsigned int id){return 8;}
API int GetVJDAxisExist(unsigned int id,unsigned int code){return code==0x30;}
API int AcquireVJD(unsigned int id){if(owned)return 0;owned=1;return 1;}
API void RelinquishVJD(unsigned int id){owned=0;}
API int GetVJDAxisMin(unsigned int id,unsigned int code,int *out){*out=1;return 1;}
API int GetVJDAxisMax(unsigned int id,unsigned int code,int *out){*out=32769;return 1;}
API int SetAxis(int value,unsigned int id,unsigned int code){axis=value;return owned;}
API int SetBtn(int value,unsigned int id,unsigned char button){pressed=value;return owned && !(id==2 && value);}
API int current(void){return owned*1000000+pressed*100000+axis;}
