#include <stddef.h>
#include "pending.h"

static struct Pending table[PENDING_MAX];
static uint32_t generation[PENDING_MAX];
static int freeSlots[PENDING_MAX];   /* ngăn xếp các ô trống */
static int freeTop = 0;
static int used = 0;

void pendingInit(void){
    for(int i = 0; i < PENDING_MAX; i++) freeSlots[i] = PENDING_MAX - 1 - i;
    freeTop = PENDING_MAX;
    used = 0;
}

struct Pending *pendingAlloc(void){
    if(freeTop == 0) return NULL;
    int slot = freeSlots[--freeTop];

    /* 32 - 12 = 20 bit cho thế hệ; bỏ qua thế hệ 0 để ipcId không bao giờ bằng 0 */
    uint32_t gen = (++generation[slot]) & 0xFFFFF;
    if(gen == 0) gen = generation[slot] = 1;

    table[slot].ipcId = (gen << PENDING_BITS) | (uint32_t)slot;
    used++;
    return &table[slot];
}

struct Pending *pendingFind(uint32_t ipcId){
    struct Pending *p = &table[ipcId & (PENDING_MAX - 1)];
    return (ipcId != 0 && p->ipcId == ipcId) ? p : NULL;
}

struct Pending *pendingAt(int slot){
    return table[slot].ipcId != 0 ? &table[slot] : NULL;
}

void pendingRelease(struct Pending *p){
    int slot = (int)(p - table);
    p->ipcId = 0;
    freeSlots[freeTop++] = slot;
    used--;
}

int pendingCount(void){
    return used;
}
