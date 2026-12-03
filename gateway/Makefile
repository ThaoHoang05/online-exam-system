CC      = gcc
CFLAGS  = -std=c11 -D_GNU_SOURCE -Wall -Wextra -g
SAN     = -fsanitize=address,undefined

# Ma nguon nam trong src/
VPATH   = src

COMMON  = conn.c stream.c frame.c tcpopt.c

all: server server_select client test_frame

# Bản chạy chính: ghép kênh bằng poll()
server: server.c poller_poll.c $(COMMON)
	$(CC) $(CFLAGS) -o $@ $^

# Bản so sánh: cùng server.c, chỉ đổi lớp poller sang select()
server_select: server.c poller_select.c $(COMMON)
	$(CC) $(CFLAGS) -o $@ $^

client: client.c stream.c frame.c
	$(CC) $(CFLAGS) -o $@ $^

test_frame: test/test_frame.c frame.c
	$(CC) $(CFLAGS) $(SAN) -o $@ $^

# Bản có AddressSanitizer + UBSan để kiểm thử
asan: CFLAGS += $(SAN)
asan: clean server server_select client

test: test_frame server server_select
	./test_frame
	python3 src/test/test_server.py ./server 5700
	python3 src/test/test_server.py ./server_select 5800

clean:
	rm -f server server_select client test_frame

.PHONY: all asan test clean
