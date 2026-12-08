OBJDIR = target
EXEC = gridmaster
PACKAGE = gridmaster

build:
	cargo build --release
	cp $(OBJDIR)/release/$(PACKAGE) $(EXEC)

run: build
	./$(EXEC)

clean:
	rm -rf $(OBJDIR)

fclean:
	rm -rf $(EXEC)

re: fclean build

.PHONY: all build run clean fclean re $(EXEC)
