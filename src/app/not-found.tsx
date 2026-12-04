import Link from "next/link";
import { StateView } from "@/components/StateView";

export default function NotFound() {
  return (
    <div className="page">
      <div className="card">
        <StateView kind="error" title="Página não encontrada" text="O endereço pode ter mudado ou não existir." action={<Link href="/" className="btn btn--outline">Voltar ao início</Link>} />
      </div>
    </div>
  );
}
