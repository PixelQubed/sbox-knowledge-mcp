# Getting Started Example

## Basic Pawn

```csharp
public class MyPawn : Pawn
{
    public override void Spawn()
    {
        base.Spawn();
        Log.Info("Pawn spawned!");
    }

    // Called every tick (for the owner client)
    public override void Simulate(IClient cl)
    {
        base.Simulate(cl);
    }

    // Called on the server every tick  
    public override void FrameSimulate(IClient cl)
    {
        base.FrameSimulate(cl);
    }
}
```
