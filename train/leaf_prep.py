import pyarrow.parquet as pq, numpy as np, io, sys
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
P='../pv/'
S=128
def dec(b):
    return np.asarray(Image.open(io.BytesIO(b)).convert('RGB').resize((S,S),Image.BILINEAR),dtype=np.uint8)
def load(files):
    X=[];Y=[]
    for f in files:
        t=pq.read_table(P+f)
        imgs=[d['bytes'] for d in t.column('image').to_pylist()]; Y+=t.column('label').to_pylist()
        with ProcessPoolExecutor(4) as ex: X+=list(ex.map(dec,imgs,chunksize=256))
    return np.stack(X),np.array(Y,dtype=np.int64)
Xt,Yt=load(['test-00000-of-00001.parquet']); np.save('Xtest.npy',Xt); np.save('Ytest.npy',Yt); print('test',Xt.shape,flush=True)
X,Y=load(['train-00000-of-00002.parquet','train-00001-of-00002.parquet']); np.save('Xtrain.npy',X); np.save('Ytrain.npy',Y); print('train',X.shape,np.bincount(Y).min(),flush=True)
