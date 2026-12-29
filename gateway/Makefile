CC      = gcc
CFLAGS  = -std=c11 -D_GNU_SOURCE -Wall -Wextra -g -Isrc
SAN     = -fsanitize=address,undefined
LDLIBS  = -lcrypto

GATEWAY = src/server.c src/clients.c src/backend.c src/pending.c \
          src/conn.c src/stream.c src/frame.c src/tcpopt.c src/clock.c src/poller.c src/log.c
HEADERS = $(wildcard src/*.h)

all: server client test_frame

server: $(GATEWAY) $(HEADERS)
	$(CC) $(CFLAGS) -o $@ $(GATEWAY) $(LDLIBS)

client: src/client.c src/stream.c src/frame.c src/clock.c $(HEADERS)
	$(CC) $(CFLAGS) -o $@ src/client.c src/stream.c src/frame.c src/clock.c $(LDLIBS)

test_frame: test/test_frame.c src/frame.c src/frame.h
	$(CC) $(CFLAGS) $(SAN) -o $@ test/test_frame.c src/frame.c $(LDLIBS)

# Build lại với AddressSanitizer + UBSan, rồi chạy `make test` để kiểm tra lỗi bộ nhớ
asan: CFLAGS += $(SAN)
asan: clean server client

test: test_frame server
	./test_frame
	node --test ../backend/test/*.test.js
	python3 test/test_server.py ./server 5700

clean:
	rm -f server client test_frame *.log

.PHONY: all asan test clean
