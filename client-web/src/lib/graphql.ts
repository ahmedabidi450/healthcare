import { ApiError, requete } from "@/lib/api"

interface ReponseGraphQL<T> {
  data?: T
  errors?: { message: string; extensions?: { code?: string } }[]
  extensions?: { sourcesIndisponibles?: string[] }
}

/** Requête GraphQL via la Gateway (POST /graphql). */
export async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const r = await requete<ReponseGraphQL<T>>("/graphql", { methode: "POST", corps: { query, variables } })
  if (r.errors?.length) {
    const e = r.errors[0]
    throw new ApiError(400, e.extensions?.code ?? "GRAPHQL", e.message)
  }
  return r.data as T
}
