/* Synthetic x64 SimConnect subset. No simulator installation or SDK files required. */
typedef unsigned int DWORD;
typedef unsigned char BYTE;
#define API __declspec(dllexport) int __stdcall
static DWORD packet[18] = {72, 1, 8, 0, 0, 1, 0, 1, 1, 8, 0, 1, 1, 3, 0, 0, 1, 1};
static int pending, connected, definitions, mappings;
API SimConnect_Open(void **handle, const char *name, void *wnd, DWORD id, void *event, DWORD index) {
    if (index != 0xffffffff || !name || wnd || id || event) return -1;
    definitions = mappings = pending = 0;
    connected = 1;
    *handle = &connected;
    return 0;
}
API SimConnect_Close(void *h) { connected = 0; return 0; }
API SimConnect_AddToDataDefinition(void *h, DWORD def, const char *name, const char *unit, DWORD type, float epsilon, DWORD id) {
    if (def != 1 || !name || !unit || type != 1 || id != 0xffffffff) return -1;
    definitions++;
    return 0;
}
API SimConnect_MapClientEventToSimEvent(void *h, DWORD id, const char *name) {
    return name && id == ++mappings ? 0 : -1;
}
API SimConnect_RequestDataOnSimObject(void *h, DWORD request, DWORD def, DWORD object, DWORD period, DWORD flags, DWORD a, DWORD b, DWORD c) {
    if (!connected || h != &connected || def != 1 || object || period != 1 || flags || a || b || c || mappings != 6 || definitions != 8) return -1;
    packet[3] = request;
    pending = 1;
    return 0;
}
API SimConnect_GetNextDispatch(void *h, void **data, DWORD *size) {
    if (!pending) return -1;
    pending = 0;
    *size = sizeof(packet);
    *data = packet;
    return 0;
}
API SimConnect_TransmitClientEvent(void *h, DWORD object, DWORD event, DWORD value, DWORD priority, DWORD flags) {
    if (object || priority != 1 || flags != 16) return -1;
    switch (event) {
        case 1: packet[10] ^= 1; break;
        case 2: packet[11] = 0; break;
        case 3: packet[11] = 1; break;
        case 4: packet[12]++; break;
        case 5: packet[12]--; break;
        case 6: packet[14] = value; break;
        default: return -1;
    }
    return 0;
}
