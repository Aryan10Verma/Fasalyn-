import numpy as np, torch, timm, time, json, torch.nn as nn, torch.nn.functional as F
torch.set_num_threads(4); torch.manual_seed(0); np.random.seed(0)
X=np.load('Xtrain.npy'); Y=np.load('Ytrain.npy')
idx=np.random.permutation(len(X)); nc=int(len(X)*0.1); cal,tr=idx[:nc],idx[nc:]
m=timm.create_model('efficientnet_b0.ra_in1k',pretrained=True,num_classes=38)
for n,p in m.named_parameters():
    if n.startswith('conv_stem') or n.startswith('bn1') or n.startswith('blocks.0') or n.startswith('blocks.1') or n.startswith('blocks.2'): p.requires_grad=False
mean=torch.tensor([0.485,0.456,0.406]).view(1,3,1,1); std=torch.tensor([0.229,0.224,0.225]).view(1,3,1,1)
def batch(ix,aug):
    x=torch.from_numpy(X[ix]).permute(0,3,1,2).float()/255
    if aug:
        if np.random.rand()<.5: x=x.flip(3)
        if np.random.rand()<.5: x=x.flip(2)
        x=x*(0.8+0.4*torch.rand(len(ix),1,1,1))  # brightness
    return ((x-mean)/std).contiguous(memory_format=torch.channels_last)
m=m.to(memory_format=torch.channels_last)
opt=torch.optim.AdamW([p for p in m.parameters() if p.requires_grad],lr=2e-3,weight_decay=1e-4)
EP=int(__import__('sys').argv[1]) if len(__import__('sys').argv)>1 else 3; B=64
steps=EP*(len(tr)//B); sched=torch.optim.lr_scheduler.OneCycleLR(opt,2e-3,total_steps=steps,pct_start=.15)
t0=time.time(); s=0
for ep in range(EP):
    m.train(); p=np.random.permutation(tr)
    for i in range(len(tr)//B):
        ix=np.sort(p[i*B:(i+1)*B]); x=batch(ix,True); y=torch.from_numpy(Y[ix])
        loss=F.cross_entropy(m(x),y); opt.zero_grad(); loss.backward(); opt.step(); sched.step(); s+=1
        if s%50==0: print(f'ep{ep} step {s}/{steps} loss {loss.item():.3f} {time.time()-t0:.0f}s',flush=True)
    torch.save(m.state_dict(),'leaf_b0.pt')
m.eval()
def logits(Xa):
    out=[]
    with torch.no_grad():
        for i in range(0,len(Xa),256):
            x=torch.from_numpy(Xa[i:i+256]).permute(0,3,1,2).float()/255; out.append(m(((x-mean)/std).contiguous(memory_format=torch.channels_last)))
    return torch.cat(out)
Lc=logits(X[cal]); yc=torch.from_numpy(Y[cal])
T=torch.ones(1,requires_grad=True); o=torch.optim.LBFGS([T],lr=.1,max_iter=100)
def cl(): o.zero_grad(); l=F.cross_entropy(Lc/T,yc); l.backward(); return l
o.step(cl); T=float(T.detach())
Xt=np.load('Xtest.npy'); yt=np.load('Ytest.npy'); Lt=logits(Xt)
def ece(P,y,nb=15):
    c,pr=P.max(1); acc=(pr==y).float(); e=0
    for a in range(nb):
        mk=(c>a/nb)&(c<=(a+1)/nb)
        if mk.any(): e+=mk.float().mean()*abs(acc[mk].mean()-c[mk].mean())
    return float(e)
yt_t=torch.from_numpy(yt); P0=F.softmax(Lt,1); P=F.softmax(Lt/T,1)
conf,pred=P.max(1); acc=float((pred==yt_t).float().mean())
res={'T':T,'test_n':len(yt),'top1':acc,'ece_before':ece(P0,yt_t),'ece_after':ece(P,yt_t)}
for th in (.5,.6,.7,.8,.9):
    k=conf>=th; res[f'abstain_{th}']={'coverage':float(k.float().mean()),'acc_answered':float((pred[k]==yt_t[k]).float().mean())}
pc={}
for c in range(38):
    k=yt_t==c; pc[c]=float((pred[k]==c).float().mean())
res['per_class']=pc; res['train_n']=len(tr); res['cal_n']=len(cal); res['minutes']=(time.time()-t0)/60
json.dump(res,open('results.json','w'),indent=1); print(json.dumps({k:v for k,v in res.items() if k!='per_class'},indent=1))
