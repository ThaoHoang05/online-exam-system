CC      = gcc
CFLAGS  = -std=c11 -D_GNU_SOURCE -Wall -Wextra -g -Isrc
SAN     = -fsanitize=address,undefined

# Phần chung của gateway; chỉ khác nhau ở lớp poller
GATEWAY = src/server.c src/clients.c src/backend.c src/pending.c \
          src/conn.c src/stream.c src/frame.c src/tcpopt.c src/clock.c
HEADERS = $(wildcard src/*.h)

all: server server_select client test_frame

# Bản chạy chính: ghép kênh bằng poll()
server: $(GATEWAY) src/poller_poll.c $(HEADERS)
	$(CC) $(CFLAGS) -o $@ $(GATEWAY) src/poller_poll.c

# Bản so sánh: cùng mã, chỉ đổi lớp poller sang select()
server_select: $(GATEWAY) src/poller_select.c $(HEADERS)
	$(CC) $(CFLAGS) -o $@ $(GATEWAY) src/poller_select.c

client: src/client.c src/stream.c src/frame.c src/clock.c $(HEADERS)
	$(CC) $(CFLAGS) -o $@ src/client.c src/stream.c src/frame.c src/clock.c

test_frame: test/test_frame.c src/frame.c src/frame.h
	$(CC) $(CFLAGS) $(SAN) -o $@ test/test_frame.c src/frame.c

# Build lại với AddressSanitizer + UBSan, rồi chạy `make test` để kiểm tra lỗi bộ nhớ
asan: CFLAGS += $(SAN)
asan: clean server server_select client

test: test_frame server server_select
	./test_frame
	node --test ../backend/test/*.test.js
	python3 test/test_server.py ./server 5700
	python3 test/test_server.py ./server_select 5800

clean:
	rm -f server server_select client test_frame *.log

.PHONY: all asan test clean
