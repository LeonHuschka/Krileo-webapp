import { redirect } from "next/navigation";

export default function Planung({searchParams}:{searchParams:{p?:string}}){
  redirect(searchParams.p ? "/social?team="+encodeURIComponent(searchParams.p) : "/social/posting");
}
