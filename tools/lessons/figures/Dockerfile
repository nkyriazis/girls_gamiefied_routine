# The book's pictures, exactly: PyMuPDF reads where the PDF places each picture, PaddleOCR (Greek, CPU) reads the
# labels printed on them. Used by tools/lessons/figures.sh. The OCR models are fetched here, once, so a run needs no
# network.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libgomp1 && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir paddlepaddle==3.3.1 paddleocr==3.7.0 pymupdf==2.2
ENV PADDLE_PDX_CACHE_HOME=/models PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK=True
RUN python -W ignore -c "from paddleocr import PaddleOCR; PaddleOCR(lang='el', use_doc_orientation_classify=False, use_doc_unwarping=False, use_textline_orientation=True, enable_mkldnn=False)" \
 && chmod -R a+rwX /models
COPY figures.py /figures.py
