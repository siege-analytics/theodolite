# Minimal makefile for Sphinx documentation.
#
#   make api    generate the API reference (TypeDoc -> source/api)
#   make html   generate the API reference, then build the site into build/html

SPHINXOPTS    ?=
SPHINXBUILD   ?= sphinx-build
TYPEDOC       ?= ../node_modules/.bin/typedoc
SOURCEDIR     = source
BUILDDIR      = build

help:
	@$(SPHINXBUILD) -M help "$(SOURCEDIR)" "$(BUILDDIR)" $(SPHINXOPTS) $(O)

api:
	rm -rf "$(SOURCEDIR)/api"
	$(TYPEDOC) --options typedoc.json

html: api
	@$(SPHINXBUILD) -M html "$(SOURCEDIR)" "$(BUILDDIR)" $(SPHINXOPTS) $(O)

clean:
	rm -rf "$(BUILDDIR)" "$(SOURCEDIR)/api"

.PHONY: help api html clean
